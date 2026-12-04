import 'server-only'
import { anthropic } from '@ai-sdk/anthropic'
import { openai } from '@ai-sdk/openai'
import type { LanguageModel } from 'ai'

// The models Lyceo can call, and how each is called. Model ids are the providers' own; each was checked against the
// AI SDK installed here (@ai-sdk/anthropic, @ai-sdk/openai 3.0.145), which knows every one of them. Nothing here
// replaces a model silently: an unknown id, or a provider whose key is missing, is an error that says so.

export type Provider = 'anthropic' | 'openai'
export type Effort = 'none' | 'low' | 'medium' | 'high'

export type ModelInfo = {
  provider: Provider
  name: string
  /** Thinks (Claude) or reasons (OpenAI) before answering: those tokens are billed as output and count toward the limit. */
  reasoning: boolean
  /** The effort the provider documents as this model's default, sent explicitly so it can't drift. */
  effort?: Effort
}

export const MODEL_INFO: Record<string, ModelInfo> = {
  'claude-sonnet-4-6': { provider: 'anthropic', name: 'Claude Sonnet 4.6', reasoning: false },
  'claude-sonnet-5-5': { provider: 'anthropic', name: 'Claude Sonnet 5.5', reasoning: true, effort: 'high' },
  'claude-opus-5-5': { provider: 'anthropic', name: 'Claude Opus 5.5', reasoning: true, effort: 'medium' },
  'claude-haiku-5-5': { provider: 'anthropic', name: 'Claude Haiku 5.5', reasoning: true, effort: 'medium' },
  'claude-haiku-4-5': { provider: 'anthropic', name: 'Claude Haiku 4.5', reasoning: false },
  'gpt-6.2-sol': { provider: 'openai', name: 'GPT-6.2 Sol', reasoning: true, effort: 'medium' },
  'gpt-6.1-terra': { provider: 'openai', name: 'GPT-6.1 Terra', reasoning: true, effort: 'medium' },
  'gpt-6-luna': { provider: 'openai', name: 'GPT-6 Luna', reasoning: true, effort: 'medium' },
}

/** A model or its provider can't be used as configured. Reported as it is; no other model is used in its place. */
export class ModelConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ModelConfigError'
  }
}

export function modelInfo(id: string): ModelInfo {
  const info = MODEL_INFO[id]
  if (!info) throw new ModelConfigError(`Unknown model "${id}". Known: ${Object.keys(MODEL_INFO).join(', ')}.`)
  return info
}

/**
 * The provider of a model. LYCEO_MODEL has always been passed to Claude as written, so a Claude id this table doesn't
 * list still goes to Claude, unchanged, as it does today; any other unknown id is an error.
 */
export function providerOf(id: string): Provider {
  if (MODEL_INFO[id]) return MODEL_INFO[id].provider
  if (id.startsWith('claude-')) return 'anthropic'
  return modelInfo(id).provider
}

const KEY: Record<Provider, string> = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY' }

/** Throws when the provider of `id` has no API key in this environment, naming the variable that's missing. */
export function requireKey(id: string, env: Record<string, string | undefined> = process.env) {
  const provider = providerOf(id)
  if (!env[KEY[provider]]?.trim())
    throw new ModelConfigError(`${MODEL_INFO[id]?.name ?? id} (${id}) needs ${KEY[provider]}, which isn't set in this environment.`)
}

/** The AI SDK model for an id. OpenAI models go through the Responses API. */
export function languageModel(id: string): LanguageModel {
  return providerOf(id) === 'openai' ? openai.responses(id) : anthropic(id)
}

/**
 * Provider options for a call. OpenAI: Standard tier (its list prices), responses not stored at OpenAI, and the
 * reasoning effort. Claude 5.5 models: the thinking effort. Sonnet 4.6 and Haiku 4.5 get none, as Lyceo sends none.
 */
export function providerOptions(id: string, effort?: Effort): Record<string, Record<string, string | boolean>> | undefined {
  const info = MODEL_INFO[id]
  if (!info) return undefined
  const level = effort ?? info.effort
  if (info.provider === 'openai')
    return { openai: { serviceTier: 'default', store: false, ...(level ? { reasoningEffort: level } : {}) } }
  if (info.reasoning && level && level !== 'none') return { anthropic: { effort: level } }
  return undefined
}

/**
 * The output limit to send: a model that thinks spends part of its limit thinking, so it gets the visible limit twice
 * over plus room for the thinking. The visible answer is still held to `visible` by the prompt and the checks.
 */
export function outputRoom(id: string, visible: number) {
  return MODEL_INFO[id]?.reasoning ? visible * 2 + 4000 : visible
}
