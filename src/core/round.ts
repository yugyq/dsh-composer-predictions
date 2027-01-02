export const budgetMs = 10_000;
// 单次尝试。重试资格由 Host 依据上下文和真实触发事件决定。
export class Round {
	private wait?: ReturnType<typeof setTimeout> | undefined;
	private deadline?: ReturnType<typeof setTimeout> | undefined;
	private controller = new AbortController();
	private started = false;
	private immediate = true;
	onLeave?: () => void;
	onTyping?: (arrived: boolean) => void;
	onTimeout?: () => void;
	onInvalid?: () => void;
	get running() {
		return this.started && !this.controller.signal.aborted;
	}
	get aborted() {
		return this.controller.signal.aborted;
	}
	restore(text: string) {
		this.started = true;
		this.text = text;
	}
	private expire() {
		if (this.aborted) return;
		this.onTimeout?.();
		this.cancel();
	}
	text: string | null = null;
	readonly id: string;
	private valid: () => boolean;
	private run: (
		signal: AbortSignal,
		valid: () => boolean,
	) => Promise<string | null | undefined>;
	private publish: () => void;
	constructor(
		id: string,
		valid: () => boolean,
		run: (
			signal: AbortSignal,
			valid: () => boolean,
		) => Promise<string | null | undefined>,
		publish: () => void,
	) {
		this.id = id;
		this.valid = valid;
		this.run = run;
		this.publish = publish;
	}
	update(eligible: boolean) {
		if (this.started || this.controller.signal.aborted) return;
		if (!eligible) {
			clearTimeout(this.wait);
			this.wait = undefined;
			this.immediate = false;
			return;
		}
		if (this.immediate) void this.start();
		else this.wait ??= setTimeout(() => void this.start(), 500);
	}
	private async start() {
		if (this.started || this.controller.signal.aborted) return;
		this.started = true;
		const signal = this.controller.signal;
		const expires = performance.now() + budgetMs;
		const valid = () =>
			!signal.aborted && performance.now() < expires && this.valid();
		this.deadline = setTimeout(() => this.expire(), budgetMs);
		try {
			if (!valid()) {
				this.onInvalid?.();
				return;
			}
			const result = await this.run(signal, valid);
			if (performance.now() >= expires) {
				this.expire();
				return;
			}
			if (result && valid()) {
				this.text = result;
				this.publish();
			}
		} catch {
			this.onInvalid?.();
		} finally {
			clearTimeout(this.deadline);
		}
	}
	pause() {
		if (!this.started) this.update(false);
		else if (this.text === null) this.cancel();
	}
	isCurrent() {
		try {
			return !this.controller.signal.aborted && this.valid();
		} catch {
			// 会话释放时，原生状态读取可能已不可用。禁止恢复无法验证的旧预测。
			return false;
		}
	}
	cancel() {
		clearTimeout(this.wait);
		clearTimeout(this.deadline);
		this.controller.abort();
		this.text = null;
	}
}
