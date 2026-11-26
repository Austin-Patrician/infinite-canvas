import { StorageError } from "@infinite-canvas/shared/storage-data";
import { useMemo } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { nanoid } from "nanoid";
import { toast } from "sonner";

import { createSettingsWriter } from "@workbench/utils/settings-writer";
import { channels } from "@workbench/services/channels/runtime";
import { network } from "@workbench/services/network/runtime";
import { defaultCallScriptId, detectChannelModel } from "@workbench/lib/model-utils";
import { defaultGenerationOptions, normalizeGenerationOptions, type GenerationOptions } from "@workbench/lib/generation-options";
import { workbenchMessageOptions } from "@workbench/components/ui/sonner";
import { NEW_API_URL } from "@workbench/constant/env";
import { callScriptsReady, listCallScripts, updateCallScripts, useCallScriptStore } from "./use-call-script-store";
import type { ModelChannel, ModelGroup, ChannelModel } from "@infinite-canvas/shared/channels";
import type { CallScript, ModelCapability } from "@infinite-canvas/shared/models";
import type { AgentModelSettings, ModelCall, ReasoningEffort } from "@infinite-canvas/shared/model-execution";

export type AiConfig = {
    agentSettings?: AgentModelSettings;
    channelMode: "remote" | "local";
    baseUrl: string;
    apiKey: string;
    channels: ModelChannel[];
    model: string;
    imageModel: string;
    videoModel: string;
    textModel: string;
    audioModel: string;
    audioVoice: string;
    audioFormat: string;
    audioSpeed: string;
    audioInstructions: string;
    videoSize: string;
    videoSeconds: string;
    vquality: string;
    videoGenerateAudio: string;
    videoWatermark: string;
    videoMode: string;
    systemPrompt: string;
    reasoningEffort: ReasoningEffort;
    models: string[];
    quality: string;
    size: string;
    background: string;
    count: string;
    canvasImageCount: string;
    proxyEnabled: boolean;
    proxyUrl: string;
    autoFocusOnSelect: boolean;
    generationOptions: GenerationOptions;
};

export const CONFIG_STORE_KEY = "infinite-canvas-v1:ai_config_store";
const GROUP_MODEL_SEPARATOR = "::";
export const LOCAL_PROXY_PACKAGE = "@basketikun/canvas-proxy";
export const DEFAULT_LOCAL_PROXY_URL = "http://127.0.0.1:23210";

export const OFFICIAL_CHANNEL_ID = "wordless";
export const OFFICIAL_GROUP_ID = "wordless-key";
const LEGACY_CONFIG_KEY = "infinite-canvas:ai_config_store";

export const defaultConfig: AiConfig = {
    channelMode: "local",
    baseUrl: NEW_API_URL,
    apiKey: "",
    channels: [{ id: OFFICIAL_CHANNEL_ID, name: "官方渠道", baseUrl: NEW_API_URL, groups: [{ id: OFFICIAL_GROUP_ID, name: "默认密钥", apiKey: "", models: [
        { name: "gpt-image-2", capability: "image" },
        { name: "grok-imagine-video", capability: "video" },
        { name: "gpt-5.5", capability: "text" },
        { name: "gpt-4o-mini-tts", capability: "audio" },
    ] }] }],
    model: encodeGroupModel(OFFICIAL_GROUP_ID, "gpt-image-2"),
    imageModel: encodeGroupModel(OFFICIAL_GROUP_ID, "gpt-image-2"),
    videoModel: encodeGroupModel(OFFICIAL_GROUP_ID, "grok-imagine-video"),
    textModel: encodeGroupModel(OFFICIAL_GROUP_ID, "gpt-5.5"),
    audioModel: encodeGroupModel(OFFICIAL_GROUP_ID, "gpt-4o-mini-tts"),
    audioVoice: "alloy",
    audioFormat: "mp3",
    audioSpeed: "1",
    audioInstructions: "",
    videoSize: "1280x720",
    videoSeconds: "6",
    vquality: "720",
    videoGenerateAudio: "true",
    videoWatermark: "false",
    videoMode: "frames",
    systemPrompt: "",
    reasoningEffort: "auto",
    models: [],
    quality: "auto",
    size: "1:1",
    background: "",
    count: "1",
    canvasImageCount: "3",
    proxyEnabled: false,
    proxyUrl: DEFAULT_LOCAL_PROXY_URL,
    autoFocusOnSelect: false,
    generationOptions: defaultGenerationOptions,
};

type ConfigStore = {
    config: AiConfig;
    isConfigOpen: boolean;
    configSelection: { tab: string; channelId?: string; groupId?: string };
    configModel: string | null;
    autoFetchGroupId: string | null;
    shouldPromptContinue: boolean;
    updateConfig: <K extends Exclude<keyof AiConfig, "channels">>(key: K, value: AiConfig[K]) => void;
    isAiConfigReady: (config: AiConfig, model: string) => boolean;
    openConfigDialog: (shouldPromptContinue?: boolean, tab?: string, model?: string) => void;
    setConfigDialogOpen: (isOpen: boolean) => void;
    clearPromptContinue: () => void;
};

export function boolConfig(value: string, fallback: boolean) {
    return value ? value === "true" : fallback;
}

export function findModelGroup(channels: ModelChannel[], groupId: string) {
    for (const channel of channels) {
        const group = channel.groups.find((item) => item.id === groupId);
        if (group) return { channel, group };
    }
}

export function findGroupModel(config: AiConfig, value: string) {
    const decoded = decodeGroupModel(value);
    if (decoded) {
        const target = findModelGroup(config.channels, decoded.groupId);
        return target && { ...target, model: target.group.models.find((item) => item.name === decoded.model) };
    }
    const matches = config.channels.flatMap((channel) => channel.groups.flatMap((group) => group.models.filter((model) => model.name === value).map((model) => ({ channel, group, model }))));
    return matches.length === 1 ? matches[0] : undefined;
}

export function modelCapabilityOf(config: AiConfig, value: string): ModelCapability | undefined {
    return findGroupModel(config, value)?.model?.capability;
}

export function resolveModelForCapability(config: AiConfig, currentModel: string | undefined, capability: ModelCapability) {
    const defaultModel = capability === "image" ? config.imageModel : capability === "video" ? config.videoModel : capability === "audio" ? config.audioModel : config.textModel;
    for (const model of [currentModel, defaultModel]) {
        if (!model) continue;
        const configuredCapability = modelCapabilityOf(config, model);
        // Keep unavailable selections visible so the readiness check blocks the
        // request. Only a known capability switch may choose another model.
        if (!configuredCapability || configuredCapability === capability) return model;
    }
    return "";
}

export function selectableModelsByCapability(config: AiConfig, capability?: ModelCapability) {
    if (!capability) return config.models;
    return config.channels.flatMap((channel) => channel.groups.flatMap((group) => group.models.filter((model) => model.capability === capability).map((model) => encodeGroupModel(group.id, model.name))));
}

export function getModelConfigIssue(config: AiConfig, value: string, scripts: CallScript[] = listCallScripts(), requestedScriptId?: string) {
    const decoded = decodeGroupModel(value);
    const name = modelOptionName(value);
    const { channel, group, model } = findGroupModel(config, value) || {};
    const scriptId = requestedScriptId ?? (model && (model.scriptId ?? defaultCallScriptId(model.name, model.capability)));
    const script = scripts.find((item) => item.id === scriptId);
    let reason: string;
    if (!value) reason = "modelRequired";
    else if (decoded && !group) reason = "groupUnavailable";
    else if (!channel || !group || !model) reason = "modelUnavailable";
    else if (!channel.baseUrl) reason = "baseUrlRequired";
    else if (!group.apiKey && !group.hasApiKey) reason = "apiKeyRequired";
    else if (!scriptId) reason = "scriptRequired";
    else if (!script) reason = "scriptUnavailable";
    else if (script.capability !== model.capability) reason = "scriptCapabilityMismatch";
    else if (!script.source) reason = "scriptEmpty";
    else return null;
    return { code: reason, message: ({ "modelRequired": "尚未选择模型，请关闭设置，在生成面板选择模型后重新发送。", "groupUnavailable": `模型「${name}」原来使用的渠道或分组已不存在，请在生成面板重新选择。`, "modelUnavailable": `当前分组无法确定模型「${name}」，请添加该模型，或在生成面板重新选择对应分组的模型。`, "baseUrlRequired": `渠道「${channel?.name}」未填写服务地址，请编辑该渠道并填写服务地址。`, "apiKeyRequired": "尚未配置官方渠道 API Key，请前往帐号中心完成设置。", "scriptRequired": `模型「${name}」尚未选择调用方式，请在渠道设置中选择。`, "scriptUnavailable": `模型「${name}」所选调用方式已被删除或不可用，请在渠道设置中重新选择。`, "scriptCapabilityMismatch": `模型「${name}」所选调用方式与模型用途不匹配，请在渠道设置中重新选择。`, "scriptEmpty": `模型「${name}」所选调用方式没有内容，请重新选择或补全调用脚本。` } as Record<string, string>)[reason], channelId: channel?.id, groupId: group?.id };
}

export const useConfigStore = create<ConfigStore>()(persist(
    (set) => ({
        config: defaultConfig,
        isConfigOpen: false,
        configSelection: { tab: "builtin:account" },
        configModel: null,
        autoFetchGroupId: null,
        shouldPromptContinue: false,
        updateConfig: (key, value) => set((state) => ({ config: { ...state.config, [key]: value } })),
        isAiConfigReady: (config, model) => !getModelConfigIssue(config, model),
        openConfigDialog: (shouldPromptContinue = false, tab = "builtin:account", configModel: string | null = null) => set({ isConfigOpen: true, shouldPromptContinue, configSelection: { tab }, configModel }),
        setConfigDialogOpen: (isConfigOpen) => set({ isConfigOpen, configModel: null }),
        clearPromptContinue: () => set({ shouldPromptContinue: false }),
    }),
    {
        name: CONFIG_STORE_KEY,
        storage: createJSONStorage(() => localStorage),
        version: 3,
        partialize: (state) => ({ config: { ...state.config, channels: [], models: [], apiKey: "", baseUrl: "" } }),
        merge: (persisted, current) => ({ ...current, config: { ...defaultConfig, ...(persisted as Pick<ConfigStore, "config"> | undefined)?.config, channels: [], models: [] } }),
    },
));

export function useEffectiveConfig() {
    const config = useConfigStore((state) => state.config);
    return useMemo(() => ({ ...config, channelMode: "local" as const }), [config]);
}

/**
 * 按模型名称去重，未选择调用方式的模型按名称和用途预选脚本。
 */
export function normalizeChannelModels(models: ChannelModel[]): ChannelModel[] {
    const seen = new Set<string>();
    return models.filter((model) => {
        if (seen.has(model.name)) return false;
        seen.add(model.name);
        return true;
    }).map((model) => ({ ...model, scriptId: model.scriptId ?? defaultCallScriptId(model.name, model.capability) }));
}

export function mergeChannelModels(current: ChannelModel[], names: string[]) {
    const known = new Map(current.map((model) => [model.name, model]));
    return normalizeChannelModels(names.map((name) => known.get(name) ?? detectChannelModel(name)));
}

export function createModelGroup({ id = nanoid(), name = "新分组", apiKey = "", hasApiKey = false, models = [] }: Partial<ModelGroup> = {}): ModelGroup {
    return { id, name, apiKey, hasApiKey, models: normalizeChannelModels(models) };
}

export function createModelChannel({ id = nanoid(), name = "新渠道", baseUrl = "", groups = [] }: Partial<ModelChannel> = {}): ModelChannel {
    return { id, name, baseUrl, groups: groups.map(createModelGroup) };
}

export function encodeGroupModel(groupId: string, model: string) {
    return `${groupId}${GROUP_MODEL_SEPARATOR}${model}`;
}

export function decodeGroupModel(value: string) {
    const index = value.indexOf(GROUP_MODEL_SEPARATOR);
    if (index < 0) return null;
    return { groupId: value.slice(0, index), model: value.slice(index + GROUP_MODEL_SEPARATOR.length) };
}

export function modelOptionName(value: string) {
    return decodeGroupModel(value)?.model || value;
}

export function modelOptionLabel(config: AiConfig, value: string) {
    const decoded = decodeGroupModel(value);
    if (!decoded) return value;
    const target = findModelGroup(config.channels, decoded.groupId);
    return target ? `${decoded.model}（${target.channel.name} / ${target.group.name}）` : decoded.model;
}

export function modelOptionsFromChannels(channels: ModelChannel[]) {
    return channels.flatMap((channel) => channel.groups.flatMap((group) => group.models.map((model) => encodeGroupModel(group.id, model.name))));
}

export function normalizeModelOptionValue(value: string | undefined, channels: ModelChannel[]) {
    if (!value) return "";
    if (decodeGroupModel(value)) return value;
    const matches = channels.flatMap((channel) => channel.groups.filter((group) => group.models.some((model) => model.name === value)));
    return matches.length === 1 ? encodeGroupModel(matches[0].id, value) : value;
}

export function resolveModelRequestConfig(config: AiConfig, value: string, requestedScriptId?: string): ModelCall {
    const issue = getModelConfigIssue(config, value, undefined, requestedScriptId);
    if (issue) throw new Error(issue.message);
    const { channel, group, model } = findGroupModel(config, value)!;
    const scriptId = requestedScriptId ?? model!.scriptId ?? defaultCallScriptId(model!.name, model!.capability);
    const callScript = listCallScripts().find((item) => item.id === scriptId)!;
    return {
        groupId: group.id,
        model: model!.name,
        baseUrl: channel.baseUrl,
        apiKey: group.apiKey,
        systemPrompt: config.systemPrompt,
        reasoningEffort: config.reasoningEffort,
        scriptId,
        script: callScript.source,
        agentSettings: model!.agentSettings,
    };
}

export function normalizeLocalProxyUrl(value: string) {
    const trimmed = value.trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export const channelWrites = createSettingsWriter(async (value: ModelChannel[]) => {
    try {
        const saved = await channels.save(value);
        if (useConfigStore.getState().config.channels === value) {
            useConfigStore.setState((state) => ({ config: withChannels(state.config, saved) }));
        }
    } catch (error) {
        throw error instanceof StorageError ? error : new StorageError("STORAGE_UNAVAILABLE");
    }
});

export async function loadChannelConfig() {
    const saved = await channels.load();
    let initial: ModelChannel[];
    let legacyConfig: Record<string, unknown> | null = null;
    if (saved === null) {
        legacyConfig = readLegacyConfig();
        initial = legacyConfig ? await migrateLegacyOfficialChannel(legacyConfig) : defaultConfig.channels;
        initial = await channels.save(initial);
    } else {
        initial = saved;
    }
    const official = normalizeOfficialChannels(initial);
    const persisted = JSON.stringify(official) === JSON.stringify(initial) ? initial : await channels.save(official);
    useConfigStore.setState((state) => ({ config: withChannels(legacyConfig ? migrateLegacyPreferences(state.config, legacyConfig) : state.config, persisted) }));
    void importChannelFromUrl();
}

function readLegacyConfig(): Record<string, unknown> | null {
    if (network.kind !== "browser") return null;
    let raw: string | null;
    try {
        raw = localStorage.getItem(LEGACY_CONFIG_KEY);
    } catch {
        throw new Error("无法读取旧版浏览器配置；未修改存储，请检查浏览器存储权限后重试。");
    }
    if (raw === null) return null;
    let config: Record<string, unknown> | undefined;
    try {
        const saved = JSON.parse(raw) as { state?: { config?: Record<string, unknown> } };
        config = saved.state?.config;
    } catch {
        throw new Error("旧版渠道配置无法读取，原始配置已保留；请先备份浏览器数据后再重试。");
    }
    const legacyChannels = config?.channels;
    if (!config || !Array.isArray(legacyChannels) || !legacyChannels.some((item) => item && typeof item === "object" && (item as { id?: string }).id === OFFICIAL_CHANNEL_ID)) {
        throw new Error("旧版渠道配置格式无法识别，原始配置已保留；请先备份浏览器数据后再重试。");
    }
    return config;
}

async function migrateLegacyOfficialChannel(config: Record<string, unknown>): Promise<ModelChannel[]> {
    const legacyChannels = config.channels as Array<Record<string, unknown>>;
    const legacy = legacyChannels.find((item) => item && item.id === OFFICIAL_CHANNEL_ID) as {
        name?: string; apiKey?: string; models?: Array<{ name?: string; capability?: ModelCapability; script?: string }>; groups?: Array<{ apiKey?: string; models?: Array<{ name?: string; capability?: ModelCapability }> }>;
    } | undefined;
    const candidateModels = legacy?.models || legacy?.groups?.[0]?.models;
    const legacyModels = Array.isArray(candidateModels) ? candidateModels : [];
    await callScriptsReady;
    const scripts = [...useCallScriptStore.getState().scripts];
    const usedIds = new Set(listCallScripts().map((script) => script.id));
    const models = legacyModels.flatMap((model) => {
        if (typeof model.name !== "string" || !model.name.trim()) return [];
        const capability = ["image", "video", "text", "audio"].includes(model.capability || "") ? model.capability! : "text" as ModelCapability;
        const source = model.script?.trim();
        if (!source) return [{ name: model.name.trim(), capability }];
        const prefix = `legacy:${OFFICIAL_CHANNEL_ID}:${encodeURIComponent(model.name.trim())}`;
        let id = prefix;
        for (let suffix = 2; usedIds.has(id) && !scripts.some((script) => script.id === id && script.source === source); suffix++) id = `${prefix}:${suffix}`;
        if (!scripts.some((script) => script.id === id && script.source === source)) {
            scripts.push({ id, name: `旧版脚本：${model.name.trim()}`, description: "从旧版官方渠道迁移", capability, source });
            usedIds.add(id);
        }
        return [{ name: model.name.trim(), capability, scriptId: id }];
    });
    if (scripts.length !== useCallScriptStore.getState().scripts.length) {
        await updateCallScripts(() => ({ scripts, removedBuiltinIds: useCallScriptStore.getState().removedBuiltinIds }));
    }
    const group = createModelGroup({ id: OFFICIAL_GROUP_ID, name: "默认密钥", apiKey: legacy?.apiKey || legacy?.groups?.[0]?.apiKey || "", models: models.length ? models : defaultConfig.channels[0].groups[0].models });
    return [createModelChannel({ id: OFFICIAL_CHANNEL_ID, name: "官方渠道", baseUrl: NEW_API_URL, groups: [group] })];
}

function migrateLegacyPreferences(current: AiConfig, legacy: Record<string, unknown>): AiConfig {
    const migrated = { ...current };
    const stringKeys = ["model", "imageModel", "videoModel", "textModel", "audioModel", "audioVoice", "audioFormat", "audioSpeed", "audioInstructions", "videoSize", "videoSeconds", "vquality", "videoGenerateAudio", "videoWatermark", "systemPrompt", "quality", "size", "background", "count", "canvasImageCount", "proxyUrl"] as const;
    const migratedValues = migrated as unknown as Record<string, unknown>;
    for (const key of stringKeys) {
        const value = legacy[key];
        if (typeof value === "string") migratedValues[key] = ["model", "imageModel", "videoModel", "textModel", "audioModel"].includes(key) && value ? encodeGroupModel(OFFICIAL_GROUP_ID, modelOptionName(value)) : value;
    }
    if (["auto", "low", "medium", "high", "xhigh"].includes(String(legacy.reasoningEffort))) migrated.reasoningEffort = legacy.reasoningEffort as ReasoningEffort;
    if (["frames", "reference"].includes(String(legacy.videoMode))) migrated.videoMode = legacy.videoMode as string;
    if (typeof legacy.proxyEnabled === "boolean") migrated.proxyEnabled = legacy.proxyEnabled;
    if (typeof legacy.autoFocusOnSelect === "boolean") migrated.autoFocusOnSelect = legacy.autoFocusOnSelect;
    if (typeof legacy.proxyUrl === "string") migrated.proxyUrl = normalizeLocalProxyUrl(legacy.proxyUrl) || DEFAULT_LOCAL_PROXY_URL;
    return migrated;
}

function normalizeOfficialChannels(value: ModelChannel[]) {
    if (!Array.isArray(value) || value.length !== 1 || value[0]?.id !== OFFICIAL_CHANNEL_ID) {
        throw new Error("渠道数据与官方渠道结构不兼容，原始数据已保留；请先导出或备份渠道数据后再处理。");
    }
    const source = value[0];
    const group = source?.groups.find((item) => item.id === OFFICIAL_GROUP_ID) ?? source?.groups[0];
    const official = createModelChannel({
        id: OFFICIAL_CHANNEL_ID,
        name: "官方渠道",
        baseUrl: NEW_API_URL,
        groups: [createModelGroup({
            id: OFFICIAL_GROUP_ID,
            name: "默认密钥",
            apiKey: group?.apiKey || "",
            hasApiKey: Boolean(group?.hasApiKey || group?.apiKey),
            models: group?.models?.length ? group.models : defaultConfig.channels[0].groups[0].models,
        })],
    });
    return JSON.stringify(value) === JSON.stringify([official]) ? value : [official];
}

/** 地址栏带 baseUrl 与 apiKey 时补齐渠道与分组，读取后立即从地址栏移除；模型由渠道设置面板自动拉取。 */
async function importChannelFromUrl() {
    const params = new URLSearchParams(location.search);
    const baseUrl = (params.get("baseUrl") ?? params.get("baseurl"))?.replace(/\/+$/, "");
    const apiKey = params.get("apiKey") ?? params.get("apikey");
    if (!baseUrl) return;
    ["baseUrl", "baseurl", "apiKey", "apikey"].forEach((key) => params.delete(key));
    history.replaceState(null, "", `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`);
    if (apiKey) toast.warning("温馨提示：您的密钥出现在了网页地址中，建议使用完后轮换密钥，避免泄漏。", { ...workbenchMessageOptions.warning, duration: 15000 });
    if (baseUrl.replace(/\/+$/, "") !== NEW_API_URL) {
        toast.error("此链接不是官方渠道地址，未导入密钥。", workbenchMessageOptions.error);
        return;
    }
    const channel = useConfigStore.getState().config.channels[0];
    const group = channel.groups.find((item) => item.id === OFFICIAL_GROUP_ID)!;
    if (apiKey) await updateChannels([{ ...channel, groups: [{ ...group, apiKey, hasApiKey: true }] }]);
    useConfigStore.setState({ isConfigOpen: true, configSelection: { tab: "builtin:account" } });
}

export function updateChannels(value: ModelChannel[]) {
    value = normalizeOfficialChannels(value.map(createModelChannel));
    useConfigStore.setState((state) => ({ config: withChannels(state.config, value) }));
    return channelWrites.save(value);
}

function withChannels(config: AiConfig, channels: ModelChannel[]): AiConfig {
    const next: AiConfig = {
        ...config,
        channels,
        models: modelOptionsFromChannels(channels),
    };
    return {
        ...next,
        generationOptions: normalizeGenerationOptions(config.generationOptions),
        imageModel: pickDefaultModel(next, "image", config.imageModel),
        videoModel: pickDefaultModel(next, "video", config.videoModel),
        textModel: pickDefaultModel(next, "text", config.textModel),
        audioModel: pickDefaultModel(next, "audio", config.audioModel),
    };
}

function pickDefaultModel(config: AiConfig, capability: ModelCapability, current: string) {
    const options = selectableModelsByCapability(config, capability);
    const normalized = normalizeModelOptionValue(current, config.channels);
    return current ? normalized : options[0] || "";
}

