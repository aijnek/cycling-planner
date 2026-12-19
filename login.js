// AIへの依頼に求めるログインと、利用者ごとの利用回数。server.js が、環境変数 COGNITO_USER_POOL_ID があるときだけ読み込む。
// ログインはCognitoのユーザープール (Googleログイン) で行い、ここではアクセストークンを確かめて、利用者ごとの固定のID (sub) だけを使う。
// 氏名やメールアドレスは受け取らず、保存もしない。利用回数はDynamoDBに、利用者と月ごとに1件 {user, item: "ai#2026-12", count, expires} で置く
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { JwtExpiredError } from "aws-jwt-verify/error";
import { DynamoDBClient, GetItemCommand, UpdateItemCommand } from "@aws-sdk/client-dynamodb";

const { COGNITO_USER_POOL_ID: userPoolId, COGNITO_CLIENT_ID: clientId, COGNITO_DOMAIN: domain, USAGE_TABLE: table } = process.env;
if (!clientId || !domain || !table) throw new Error("ログインを使うには COGNITO_CLIENT_ID、COGNITO_DOMAIN、USAGE_TABLE も設定してください");

// 1人が1か月にAIへ依頼できる回数。既定値は置かず、動かす側 (AWSではinfraのconfig.ts) が決める。0にするとAIへの依頼を受け付けない
if (!/^\d+$/.test(process.env.AI_MONTHLY_LIMIT ?? "")) throw new Error("ログインを使うには AI_MONTHLY_LIMIT (0以上の整数) も設定してください");
export const LIMIT = Number(process.env.AI_MONTHLY_LIMIT);
// 画面がログインの画面を開くのに使う値。どちらも秘密ではない
export const config = { domain, clientId };

export class LimitReached extends Error {}

const verifier = CognitoJwtVerifier.create({ userPoolId, tokenUse: "access", clientId });
const db = new DynamoDBClient({});

// トークンを確かめて利用者のIDを返す。確かめられなければnull
export async function userOf(token) {
  if (typeof token !== "string" || !token) return null;
  try {
    return (await verifier.verify(token)).sub;
  } catch (e) {
    // 期限切れはふつうに起こる。それ以外は設定の間違いに気づけるように記録する (トークンの中身は記録に出ない)
    if (!(e instanceof JwtExpiredError)) console.error(`トークンを確かめられませんでした: ${e.message}`);
    return null;
  }
}

// 回数を数える月。日本時間で区切る
const month = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7);
const key = (user) => ({ user: { S: user }, item: { S: `ai#${month()}` } });
const NAMES = { "#n": "count", "#x": "expires" };

// 今月の利用回数
export async function usedBy(user) {
  const r = await db.send(new GetItemCommand({
    TableName: table, Key: key(user), ProjectionExpression: "#n", ExpressionAttributeNames: { "#n": "count" },
  }));
  return Number(r.Item?.count?.N ?? 0);
}

// 利用回数を1増やし、増やした後の回数を返す。上限に達していればLimitReached。
// 確認と加算を1回の書き込みで行うので、同時に依頼しても上限を超えない。古い月の記録は70日後に消える (expiresをTTLに指定する)
export async function useOnce(user) {
  // 0回の月は、記録のない利用者でも下の条件 (attribute_not_exists) を通ってしまうので、書き込む前に断る
  if (LIMIT === 0) throw new LimitReached("いまはAIへの依頼を受け付けていません");
  try {
    const r = await db.send(new UpdateItemCommand({
      TableName: table,
      Key: key(user),
      UpdateExpression: "ADD #n :one SET #x = if_not_exists(#x, :x)",
      ConditionExpression: "attribute_not_exists(#n) OR #n < :limit",
      ExpressionAttributeNames: NAMES,
      ExpressionAttributeValues: {
        ":one": { N: "1" }, ":limit": { N: String(LIMIT) }, ":x": { N: String(Math.floor(Date.now() / 1000) + 70 * 86400) },
      },
      ReturnValues: "UPDATED_NEW",
    }));
    return Number(r.Attributes.count.N);
  } catch (e) {
    if (e.name === "ConditionalCheckFailedException") {
      throw new LimitReached(`今月のAIへの依頼は上限の${LIMIT}回に達しました。来月になるとまた使えます`);
    }
    console.error(e); // AWSのエラー文は画面に出さない
    throw new Error("AIへの依頼を受け付けられませんでした。しばらくしてからやり直してください");
  }
}

// 失敗した依頼の分を戻す
export async function giveBack(user) {
  await db.send(new UpdateItemCommand({
    TableName: table,
    Key: key(user),
    UpdateExpression: "ADD #n :minus",
    ConditionExpression: "#n > :zero",
    ExpressionAttributeNames: { "#n": "count" },
    ExpressionAttributeValues: { ":minus": { N: "-1" }, ":zero": { N: "0" } },
  }));
}
