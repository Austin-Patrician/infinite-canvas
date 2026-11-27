import assert from "node:assert/strict";
import { test } from "node:test";
import { findLegacyOfficialChannel } from "../src/stores/legacy-channel-migration.ts";

test("旧版官方渠道 ID 变更时按地址识别", () => {
    const channel = { id: "custom-id", baseUrl: "https://api.example.com/v1/" };
    assert.equal(findLegacyOfficialChannel([channel], "wordless", "https://api.example.com"), channel);
});

test("旧版渠道地址与官方地址不同时不误迁移", () => {
    const channel = { id: "custom-id", baseUrl: "https://other.example.com" };
    assert.equal(findLegacyOfficialChannel([channel, { id: "another", baseUrl: "https://elsewhere.example" }], "wordless", "https://api.example.com"), undefined);
});

test("多个无法确认的旧版渠道不会被猜测为官方渠道", () => {
    assert.equal(findLegacyOfficialChannel([
        { id: "provider-a", baseUrl: "https://a.example.com" },
        { id: "provider-b", baseUrl: "https://b.example.com" },
    ], "wordless", "https://api.example.com"), undefined);
});

test("唯一旧版渠道地址不匹配时也不猜测迁移", () => {
    const channel = { id: "default", baseUrl: "https://provider.example/v1", apiKey: "local-key" };
    assert.equal(findLegacyOfficialChannel([channel], "wordless", "https://api.example.com"), undefined);
});
