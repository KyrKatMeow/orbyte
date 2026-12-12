export type ByteAIWorkerBridge = {
  isAvailable(): boolean;
  respond(prompt: string): Promise<string>;
};

export { default } from './src/ByteAIWorker';
