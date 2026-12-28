import { remoteInfo } from "./shared/contract.ts";
export const TYPERT = {
	package: "dsh-composer-predictions",
	face: "host",
	schemas: [],
	get invocations() {
		return remoteInfo.descriptors;
	},
	model: { services: [], events: [], objects: [] },
};
