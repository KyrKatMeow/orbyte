export type ByteAIWorkerBridge = {
  isAvailable(): boolean;
  respond(prompt: string): Promise<string>;
};

const unavailable: ByteAIWorkerBridge = {
  isAvailable: () => false,
  respond: async () => { throw new Error('Apple Intelligence is only available on supported iPhone and iPad devices.'); },
};

export default unavailable;
