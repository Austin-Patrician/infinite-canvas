import { useCallback } from "react";
import { toast } from "sonner";

import { useAccountStore } from "@workbench/stores/use-account-store";
import { useConfigStore } from "@workbench/stores/use-config-store";
import { workbenchMessageOptions } from "@workbench/components/ui/sonner";

/**
 * 开始创作前的账号检查：没有密钥或余额不足时提示，并把配置弹窗停在帐号中心。
 * 返回 true 表示可以继续，调用方直接 return 即可。
 */
export function useAccountGuard() {
    const ensureUsable = useAccountStore((state) => state.ensureUsable);
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);

    return useCallback(async () => {
        const usability = await ensureUsable();
        if (usability === "ready") return true;
        toast.warning(usability === "missing-key" ? "尚未配置 API Key，请先在帐号中心完成设置。" : "帐号余额不足，请充值或更换 API Key。", workbenchMessageOptions.warning);
        openConfigDialog(false, "builtin:account");
        return false;
    }, [ensureUsable, openConfigDialog]);
}
