import { requireNativeModule } from 'expo-modules-core';
import type { ByteAIWorkerBridge } from '..';

export default requireNativeModule<ByteAIWorkerBridge>('OrbyteByteAI');
