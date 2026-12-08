import { Tiktoken, type TiktokenBPE } from 'js-tiktoken/lite';

export type SupportedEncoding = 'o200k_base' | 'cl100k_base';

export interface TokenizeRequest {
  id: number;
  encoding: SupportedEncoding;
  systemPrompt: string;
  toolSchemas: string;
  userContext: string;
}

export interface TokenizeResponse {
  id: number;
  encoding: SupportedEncoding;
  systemTokens: number;
  toolTokens: number;
  userTokens: number;
  totalTokens: number;
  durationMs: number;
}

const encoderCache = new Map<SupportedEncoding, Tiktoken>();

async function getOrCreateEncoder(encoding: SupportedEncoding): Promise<Tiktoken> {
  const cached = encoderCache.get(encoding);
  if (cached) return cached;

  let ranks: TiktokenBPE;
  if (encoding === 'cl100k_base') {
    const mod = await import('js-tiktoken/ranks/cl100k_base');
    ranks = mod.default;
  } else {
    const mod = await import('js-tiktoken/ranks/o200k_base');
    ranks = mod.default;
  }

  const enc = new Tiktoken(ranks);
  encoderCache.set(encoding, enc);
  return enc;
}

self.onmessage = async (event: MessageEvent<TokenizeRequest>) => {
  const { id, encoding, systemPrompt, toolSchemas, userContext } = event.data;
  const start = performance.now();

  const encoder = await getOrCreateEncoder(encoding);
  const systemTokens = systemPrompt ? encoder.encode(systemPrompt).length : 0;
  const toolTokens = toolSchemas ? encoder.encode(toolSchemas).length : 0;
  const userTokens = userContext ? encoder.encode(userContext).length : 0;

  const response: TokenizeResponse = {
    id,
    encoding,
    systemTokens,
    toolTokens,
    userTokens,
    totalTokens: systemTokens + toolTokens + userTokens,
    durationMs: Number((performance.now() - start).toFixed(1)),
  };

  self.postMessage(response);
};
