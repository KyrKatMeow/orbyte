import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { apiRequest } from '../api/client';
import { useApp } from '../state/app-context';
import ByteAIWorker from './bridge';
import { getByteAIWorkerDeviceID, getByteAIWorkerPreference, subscribeByteAIWorkerPreference, type ByteAIWorkerPreference } from './preferences';

type WorkerTask = { job_id: string; claim_token: string; prompt: string };
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function ByteAIWorkerHost() {
  const { ready, token, me, bootstrap } = useApp();
  const [preference, setPreference] = useState<ByteAIWorkerPreference>({ enabled: false, accountID: null });

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeByteAIWorkerPreference(value => { if (active) setPreference(value); });
    void getByteAIWorkerPreference().then(value => { if (active) setPreference(value); });
    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!ready || Platform.OS !== 'ios' || !token || !me?.id || bootstrap?.restricted || !preference.enabled || preference.accountID !== me.id || !ByteAIWorker.isAvailable()) return;
    let active = true;
    let registered = false;
    const controller = new AbortController();

    const work = async () => {
      const deviceID = await getByteAIWorkerDeviceID();
      if (!active) return;
      try {
        await apiRequest('/api/byte/ai/worker/register', { method: 'POST', body: { device_id: deviceID, enabled: true }, token, signal: controller.signal, silentOperationActivity: true });
        registered = true;
      } catch { return; }

      while (active) {
        if (AppState.currentState !== 'active') { await wait(2_000); continue; }
        try {
          const result = await apiRequest<{ task?: WorkerTask | null }>('/api/byte/ai/worker/next', { method: 'POST', body: { device_id: deviceID, enabled: true }, token, signal: controller.signal, silentOperationActivity: true });
          if (!active) break;
          const task = result.task;
          if (!task) { await wait(4_000); continue; }
          let answer: string | null = null;
          let error: string | null = null;
          try { answer = await ByteAIWorker.respond(task.prompt); }
          catch { error = 'Apple Intelligence could not process this request.'; }
          if (!active) break;
          await apiRequest('/api/byte/ai/worker/complete', {
            method: 'POST',
            token,
            signal: controller.signal,
            silentOperationActivity: true,
            body: {
            device_id: deviceID,
            job_id: task.job_id,
            claim_token: task.claim_token,
            answer,
            error,
            },
          });
        } catch {
          if (active) await wait(8_000);
        }
      }
    };

    void work();
    return () => {
      active = false;
      controller.abort();
      if (registered) {
        void getByteAIWorkerDeviceID().then(deviceID => apiRequest('/api/byte/ai/worker/register', { method: 'POST', body: { device_id: deviceID, enabled: false }, token, silentOperationActivity: true }).catch(() => undefined));
      }
    };
  }, [bootstrap?.restricted, me?.id, preference.accountID, preference.enabled, ready, token]);

  return null;
}
