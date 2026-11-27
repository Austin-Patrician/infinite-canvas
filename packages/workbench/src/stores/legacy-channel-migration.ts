export function findLegacyOfficialChannel(channels: unknown[], officialId: string, officialBaseUrl: string): Record<string, unknown> | undefined {
    const match = channels.find((channel) => {
        if (!channel || typeof channel !== "object") return false;
        const candidate = channel as Record<string, unknown>;
        return candidate.id === officialId || (
            typeof candidate.baseUrl === "string" && normalizeBaseUrlKey(candidate.baseUrl) === normalizeBaseUrlKey(officialBaseUrl)
        );
    });
    if (match && typeof match === "object") return match as Record<string, unknown>;
}

function normalizeBaseUrlKey(baseUrl: string) {
    try {
        const url = new URL(baseUrl.trim());
        url.hash = "";
        return stripTrailingVersion(url.toString().replace(/\/+$/, ""));
    } catch {
        return stripTrailingVersion(baseUrl.trim().replace(/\/+$/, ""));
    }
}

function stripTrailingVersion(baseUrl: string) {
    return baseUrl.replace(/\/v1$/i, "");
}
