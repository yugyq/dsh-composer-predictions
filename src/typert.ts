import { remoteInfo } from "./shared/contract.ts";
export const TYPERT = {
	package: "dsh-composer-quill-next",
	face: "host",
	schemas: [],
	get invocations() {
		return remoteInfo.descriptors;
	},
	model: { services: [], events: [], objects: [] },
};
