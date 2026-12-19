import Anthropic from '@anthropic-ai/sdk';
import { getStore } from '@netlify/blobs';

export const MODEL = process.env.CHAT_MODEL || 'claude-opus-5-5';
// Models that take the server-side refusal fallback.
const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1'];
export const usesFallback = () => FALLBACK_MODELS.includes(MODEL);

let client;
export const claude = () => (client ||= new Anthropic());

const store = () => getStore('paced-materials');
export async function materials() {
  return (await store().get('index', { type: 'json' })) || [];
}
export async function saveMaterials(list) {
  await store().setJSON('index', list);
}
