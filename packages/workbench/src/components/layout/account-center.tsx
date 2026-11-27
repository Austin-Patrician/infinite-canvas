import { useEffect, useId, useState } from "react";
import { ExternalLink, KeyRound, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@infinite-canvas/plugin-sdk/ui/button";
import { Input } from "@infinite-canvas/plugin-sdk/ui/input";
import { useCopyText } from "@workbench/hooks/use-copy-text";
import { NEW_API_BASE_URL, NEW_API_KEYS_URL, formatNewApiQuota } from "@workbench/services/api/new-api";
import { OFFICIAL_CHANNEL_ID, OFFICIAL_GROUP_ID, useConfigStore } from "@workbench/stores/use-config-store";
import { useAccountStore } from "@workbench/stores/use-account-store";
import { workbenchMessageOptions } from "@workbench/components/ui/sonner";
import { ChannelRemoveConfirmation } from "@workbench/components/layout/channel-remove-confirmation";

export function AccountCenter() {
    const copyText = useCopyText();
    const channel = useConfigStore((state) => state.config.channels.find((item) => item.id === OFFICIAL_CHANNEL_ID));
    const group = channel?.groups.find((item) => item.id === OFFICIAL_GROUP_ID);
    const apiKey = group?.apiKey || "";
    const keyConfigured = Boolean(apiKey || group?.hasApiKey);
    const usage = useAccountStore((state) => state.usage);
    const applyApiKey = useAccountStore((state) => state.applyApiKey);
    const clearApiKey = useAccountStore((state) => state.clearApiKey);
    const refreshOfficialModels = useAccountStore((state) => state.refreshOfficialModels);
    const refreshUsage = useAccountStore((state) => state.refreshUsage);
    const [draftKey, setDraftKey] = useState(apiKey);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const keyHelpId = useId();

    useEffect(() => { setDraftKey(apiKey); }, [apiKey]);
    useEffect(() => { void refreshUsage(); }, [refreshUsage]);

    const saveKey = async () => {
        setBusy(true);
        setError("");
        try {
            const count = await applyApiKey(draftKey);
            if (!apiKey) setDraftKey("");
            toast.success(`密钥已保存，已同步 ${count} 个模型`, workbenchMessageOptions.success);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "请求失败，请检查 API Key 后重试。");
        } finally {
            setBusy(false);
        }
    };

    const syncModels = async () => {
        setBusy(true);
        setError("");
        try {
            const count = await refreshOfficialModels();
            toast.success(`已同步 ${count} 个模型`, workbenchMessageOptions.success);
            await refreshUsage();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "模型同步失败，请检查密钥后重试。");
        } finally {
            setBusy(false);
        }
    };

    const clearKey = async () => {
        try {
            await clearApiKey();
            setDraftKey("");
            setError("");
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "密钥清除失败，请检查存储后重试。");
        }
    };

    const unlimited = usage?.unlimitedQuota === true;
    const balance = unlimited ? usage?.userAvailable : usage?.totalAvailable;
    const used = unlimited ? usage?.userUsed ?? usage?.totalUsed : usage?.totalUsed;

    return <div className="grid gap-4">
        <section className="rounded-lg border border-(--channel-line) p-4">
            <h2 className="m-0 text-sm font-semibold">帐号与密钥</h2>
            <ol className="mt-3 grid gap-2 pl-5 text-sm leading-6 text-(--channel-secondary) marker:font-semibold marker:text-primary">
                <li>前往官方服务创建帐号：<a className="inline-flex items-center gap-1 text-primary" href={NEW_API_BASE_URL} target="_blank" rel="noreferrer">打开官网<ExternalLink aria-hidden className="size-3.5" /></a></li>
                <li>创建 API Key：<a className="inline-flex items-center gap-1 text-primary" href={NEW_API_KEYS_URL} target="_blank" rel="noreferrer">管理密钥<ExternalLink aria-hidden className="size-3.5" /></a></li>
                <li>创建密钥时，将分组选择为 <strong className="font-semibold text-foreground">【生图】特惠</strong>。</li>
                <li>将密钥粘贴到下方并点击「保存密钥」。</li>
                <li><strong className="font-semibold text-foreground">备注：</strong>充值余额请前往 <a className="inline-flex items-center gap-1 text-primary" href={`${NEW_API_BASE_URL}/wallet`} target="_blank" rel="noreferrer">官方充值页面<ExternalLink aria-hidden className="size-3.5" /></a>。</li>
            </ol>
        </section>
        {error ? <div role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{error}</div> : null}
        <section className="rounded-lg border border-(--channel-line) p-4">
            <div className="flex items-center gap-2 text-sm font-semibold"><KeyRound aria-hidden className="size-4" /><label htmlFor="official-api-key">API Key</label></div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                <Input id="official-api-key" name="apiKey" type="password" autoComplete="current-password" autoCapitalize="none" spellCheck={false} aria-describedby={keyHelpId} className="max-w-[420px]" value={draftKey} placeholder="sk-..." onChange={(event) => setDraftKey(event.target.value)} />
                <Button type="button" disabled={busy || !draftKey.trim() || draftKey.trim() === apiKey} onClick={() => void saveKey()}>保存密钥</Button>
                {keyConfigured ? <>
                    {apiKey ? <Button type="button" variant="ghost" onClick={() => void copyText(apiKey, "密钥已复制")}>复制</Button> : null}
                    <ChannelRemoveConfirmation question="清除已保存的 API Key？" description="清除后需要重新填写密钥才能继续生成。" action="移除" onConfirm={clearKey}>
                        <Button type="button" variant="ghost">清除密钥</Button>
                    </ChannelRemoveConfirmation>
                </> : null}
            </div>
            <p id={keyHelpId} className="mb-0 mt-2 text-xs text-(--channel-secondary)">{group?.hasApiKey && !apiKey ? "密钥已安全保存在本地服务中；浏览器页面不会读取密钥原文。" : "密钥保存在本机渠道存储中，并用于官方渠道的模型请求。"}</p>
            {keyConfigured ? <>
                <div className="mt-4 grid gap-3 border-t border-(--channel-line) pt-3 text-sm sm:grid-cols-3">
                    <div><div className="text-xs text-(--channel-secondary)">可用额度</div><div className="mt-1 font-medium">{balance === undefined ? "暂不可用" : formatNewApiQuota(balance)}</div></div>
                    <div><div className="text-xs text-(--channel-secondary)">已用额度</div><div className="mt-1 font-medium">{used === undefined ? "暂不可用" : formatNewApiQuota(used)}</div></div>
                    <div><div className="text-xs text-(--channel-secondary)">模型数量</div><div className="mt-1 font-medium">{group?.models.length || 0}</div></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Button type="button" variant="ghost" disabled={busy} onClick={() => void syncModels()}><RefreshCw aria-hidden className="size-4" />同步模型</Button>
                    <span className="text-xs text-(--channel-secondary)">{unlimited ? "无限额度密钥的余额按帐号额度展示。" : "固定额度密钥按密钥额度展示。"}</span>
                </div>
            </> : null}
        </section>
    </div>;
}
