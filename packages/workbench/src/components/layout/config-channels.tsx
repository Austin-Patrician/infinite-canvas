import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@infinite-canvas/plugin-sdk/ui/button";
import { Input } from "@infinite-canvas/plugin-sdk/ui/input";
import type { ModelChannel } from "@infinite-canvas/shared/channels";
import { workbenchMessageOptions } from "@workbench/components/ui/sonner";
import { OFFICIAL_CHANNEL_ID, OFFICIAL_GROUP_ID, createModelGroup, updateChannels, useConfigStore } from "@workbench/stores/use-config-store";
import { ChannelEditorPanel } from "./channel-editor-panel";
import styles from "./app-config-modal.module.css";

export function ConfigChannels({ signal }: { signal: AbortSignal }) {
    const config = useConfigStore((state) => state.config);
    const channel = config.channels.find((item) => item.id === OFFICIAL_CHANNEL_ID) ?? config.channels[0];
    const group = channel?.groups.find((item) => item.id === OFFICIAL_GROUP_ID) ?? channel?.groups[0];
    const [name, setName] = useState(channel?.name || "官方渠道");

    useEffect(() => {
        setName(channel?.name || "官方渠道");
    }, [channel?.id, channel?.name]);

    if (!channel || !group) return null;

    const saveChannel = (next: ModelChannel) => {
        if (signal.aborted) return;
        void updateChannels([next]).catch(() => toast.error("渠道尚未保存，请检查存储后重试。", workbenchMessageOptions.error));
    };

    const updateChannel = (next: ModelChannel) => saveChannel({ ...next, id: OFFICIAL_CHANNEL_ID, name: name.trim() || "官方渠道", baseUrl: channel.baseUrl, groups: [next.groups.find((item) => item.id === OFFICIAL_GROUP_ID) ?? next.groups[0] ?? createModelGroup({ id: OFFICIAL_GROUP_ID, name: "默认密钥" })] });

    return <div className={`${styles.channels} flex min-h-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6`}>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
                <h2 className="m-0 text-base font-semibold">官方渠道</h2>
                <p className="m-0 mt-1 text-sm text-(--channel-secondary)">官方渠道地址固定由应用配置提供，API Key 和模型列表可以在这里维护。</p>
            </div>
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <label htmlFor="official-channel-name" className="grid gap-1.5 text-xs font-medium">渠道名称<Input id="official-channel-name" name="channelName" value={name} onChange={(event) => setName(event.target.value)} onBlur={() => updateChannel(channel)} /></label>
            <label htmlFor="official-channel-url" className="grid gap-1.5 text-xs font-medium">服务地址<Input id="official-channel-url" name="channelUrl" value={channel.baseUrl} disabled /></label>
        </div>
        <div className="min-h-[420px] flex-1 overflow-hidden rounded-xl border border-(--channel-line)">
            <ChannelEditorPanel channel={{ ...channel, name }} groupId={group.id} onChange={updateChannel} hideApiKey />
        </div>
        <div className="mt-3 flex justify-end">
            <Button type="button" variant="ghost" onClick={() => updateChannel({ ...channel, name })}><Save aria-hidden className="size-4" />保存渠道设置</Button>
        </div>
    </div>;
}
