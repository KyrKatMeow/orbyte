import type { ByteAIWorkerBridge } from '..';

const unsupported: ByteAIWorkerBridge = {
  isAvailable: () => false,
  respond: async () => { throw new Error('Apple Intelligence is only available on supported iPhone and iPad devices.'); },
};

export default unsupported;
