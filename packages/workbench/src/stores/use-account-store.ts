import { create } from "zustand";

import { fetchNewApiKeyUsage, type NewApiKeyUsage } from "@workbench/services/api/new-api";
import { channels } from "@workbench/services/channels/runtime";
import { OFFICIAL_CHANNEL_ID, OFFICIAL_GROUP_ID, useConfigStore, channelWrites, updateChannels, mergeChannelModels, createModelGroup } from "@workbench/stores/use-config-store";

/** 开始创作前的账号可用性：ready 可以继续，另外两种都要引导去帐号中心。 */
export type AccountUsability = "ready" | "missing-key" | "insufficient-quota";

/** 账号相关的状态都基于本地密钥：余额、可用模型、以及密钥本身。 */
type AccountStore = {
    usage: NewApiKeyUsage | null;
    refreshUsage: () => Promise<void>;
    ensureUsable: () => Promise<AccountUsability>;
    clearApiKey: () => Promise<void>;
    /** 保存密钥并用它拉一次模型，拉不到就抛错，让调用方提示用户。 */
    applyApiKey: (apiKey: string) => Promise<number>;
    refreshOfficialModels: () => Promise<number>;
};

function officialChannel() {
    return useConfigStore.getState().config.channels.find((item) => item.id === OFFICIAL_CHANNEL_ID);
}

function officialApiKey() {
    return officialChannel()?.groups.find((item) => item.id === OFFICIAL_GROUP_ID)?.apiKey || "";
}

function officialKeyConfigured() {
    const group = officialChannel()?.groups.find((item) => item.id === OFFICIAL_GROUP_ID);
    return Boolean(group?.apiKey || group?.hasApiKey);
}

export const useAccountStore = create<AccountStore>()((set, get) => ({
    usage: null,

    /** 用密钥本身查余额和用量，不需要登录态。 */
    refreshUsage: async () => {
        const apiKey = officialApiKey();
        if (!apiKey) {
            set({ usage: null });
            return;
        }
        try {
            set({ usage: await fetchNewApiKeyUsage(apiKey) });
        } catch {
            set({ usage: null });
        }
    },

    /** 没有密钥、或余额已经用完时返回原因；余额查不到时不拦截，交给服务端报错。 */
    ensureUsable: async () => {
        if (!officialKeyConfigured()) return "missing-key";
        await get().refreshUsage();
        const usage = get().usage;
        if (!usage) return "ready";
        const available = usage.unlimitedQuota ? usage.userAvailable : usage.totalAvailable;
        return available === undefined || available > 0 ? "ready" : "insufficient-quota";
    },

    /** 清除本地保存的密钥：模型列表保留，下次保存新密钥时会重新同步。 */
    clearApiKey: async () => {
        const channel = officialChannel();
        const group = channel?.groups.find((item) => item.id === OFFICIAL_GROUP_ID);
        if (channel && group) await updateChannels([{ ...channel, groups: [{ ...group, apiKey: "", hasApiKey: false }] }]);
        void get().refreshUsage();
    },

    applyApiKey: async (apiKey) => {
        const key = apiKey.trim();
        if (!key) throw new Error("missing key");
        const channel = officialChannel();
        const group = channel?.groups.find((item) => item.id === OFFICIAL_GROUP_ID);
        if (!channel || !group) throw new Error("official channel unavailable");
        await updateChannels([{ ...channel, groups: [{ ...group, apiKey: key, hasApiKey: true }] }]);
        const count = await get().refreshOfficialModels();
        await get().refreshUsage();
        return count;
    },

    refreshOfficialModels: async () => {
        const channel = officialChannel();
        const group = channel?.groups.find((item) => item.id === OFFICIAL_GROUP_ID);
        if (!channel || (!group?.apiKey && !group?.hasApiKey)) throw new Error("missing key");
        await channelWrites.flush();
        const models = await channels.listModels(channel, group, "openai");
        await updateChannels([{ ...channel, groups: [createModelGroup({ ...group, models: mergeChannelModels(group.models, models) })] }]);
        return models.length;
    },
}));
