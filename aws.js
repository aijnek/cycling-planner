// AWSに置いたときだけ使う部分。server.js は、環境変数で指定されたときだけこのファイルを読み込む。
// - claudeCredentials: APIキーを置かずにClaudeを呼ぶための認証 (Workload Identity Federation)
// - signer: Lambdaの関数URL (AWS_IAM認証) に置いたBRouterを、署名付きで呼ぶ
import { createHash, createHmac } from "node:crypto";
import { oidcFederationProvider } from "@anthropic-ai/sdk/lib/credentials/oidc-federation";
import { STSClient, GetWebIdentityTokenCommand } from "@aws-sdk/client-sts";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { SignatureV4 } from "@smithy/signature-v4";

// 実行ロールでSTSから署名付きのトークン (JWT) を受け取り、Anthropicの短期間のアクセストークンに交換する。
// 交換と、期限が近づいたときの取り直しはSDKが行う。Claude Consoleの「Workload identity」で作ったルール、
// 組織、サービスアカウントのIDを環境変数で渡す (どれも秘密情報ではない)。
// https://platform.claude.com/docs/en/manage-claude/wif-providers/aws
export function claudeCredentials() {
  const need = (name) => {
    if (!process.env[name]) throw new Error(`${name} が設定されていません`);
    return process.env[name];
  };
  const sts = new STSClient({}); // リージョンは実行環境の AWS_REGION
  return oidcFederationProvider({
    identityTokenProvider: async () => {
      const out = await sts.send(new GetWebIdentityTokenCommand({
        Audience: ["https://api.anthropic.com"],
        SigningAlgorithm: "RS256",
        DurationSeconds: 900,
      }));
      return out.WebIdentityToken;
    },
    federationRuleId: need("ANTHROPIC_FEDERATION_RULE_ID"),
    organizationId: need("ANTHROPIC_ORGANIZATION_ID"),
    serviceAccountId: process.env.ANTHROPIC_SERVICE_ACCOUNT_ID,
    workspaceId: process.env.ANTHROPIC_WORKSPACE_ID,
    baseURL: (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, ""),
    fetch,
  });
}

// SignatureV4 に渡すSHA-256。Node.jsのcryptoで足りるので、署名用の依存を増やさない
class Sha256 {
  constructor(secret) {
    this.hash = secret ? createHmac("sha256", secret) : createHash("sha256");
  }
  update(data) {
    this.hash.update(data);
  }
  async digest() {
    return new Uint8Array(this.hash.digest());
  }
}

// 署名の計算と同じ形 (英数字と -_.~ 以外をすべて%XXにする) で、名前と値を書く
const escape = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// endpoint (関数URL) へのGETに、実行ロールの資格情報でSigV4の署名を付けて送る関数を返す。
// BRouterの問い合わせは "|" や ":" を含む。送る文字列と署名の計算に使う文字列が食い違わないよう、
// 問い合わせを名前と値に分けてから、署名と同じ形で書き直して送る
export function signer(endpoint) {
  const region = /\.lambda-url\.([a-z0-9-]+)\.on\.aws$/.exec(new URL(endpoint).hostname)?.[1] ?? process.env.AWS_REGION;
  if (!region) throw new Error("BROUTER_URL からリージョンが分からず、AWS_REGION も設定されていません");
  const v4 = new SignatureV4({ service: "lambda", region, credentials: defaultProvider(), sha256: Sha256 });
  return async (href, init = {}) => {
    const url = new URL(href);
    const query = {};
    for (const pair of url.search.slice(1).split("&")) {
      if (!pair) continue;
      const i = pair.indexOf("=");
      query[decodeURIComponent(i < 0 ? pair : pair.slice(0, i))] = i < 0 ? "" : decodeURIComponent(pair.slice(i + 1));
    }
    const signed = await v4.sign({
      method: "GET",
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port ? Number(url.port) : undefined,
      path: url.pathname,
      query,
      headers: { host: url.host },
    });
    const { host, ...headers } = signed.headers; // Host はfetchが付ける
    const search = Object.entries(query).map(([k, v]) => `${escape(k)}=${escape(v)}`).join("&");
    return fetch(`${url.origin}${url.pathname}?${search}`, { ...init, headers: { ...init.headers, ...headers } });
  };
}
