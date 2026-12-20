// 画面の「フィードバックを送る」から届いた意見を、運営者のメールに届ける。
// - FEEDBACK_TO があるとき: Amazon SES で FEEDBACK_FROM から FEEDBACK_TO に送る (AWSに置いたとき)
// - ないとき: サーバーの記録 (標準エラー) に出すだけ (手元のサーバー)
// いたずらで大量に届かないよう、アプリ全体で1日 (日本時間) に受け付ける件数に上限を置く。
// USAGE_TABLE (AIの利用回数と同じDynamoDBの表) があればそこで数え、なければこのプロセスの中だけで数える
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { DynamoDBClient, UpdateItemCommand } from "@aws-sdk/client-dynamodb";

const { FEEDBACK_TO: to, FEEDBACK_FROM: from = "Route Prep <support@routeprep.app>", USAGE_TABLE: table } = process.env;
const DAILY_LIMIT = Number(process.env.FEEDBACK_DAILY_LIMIT) || 50;
export const MAX_TEXT = 2000;

export class FeedbackError extends Error {}
export class FeedbackLimit extends Error {}

const ses = to ? new SESv2Client({}) : null;
const db = table ? new DynamoDBClient({}) : null;

const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
let localDay = "", localCount = 0;

// 今日の件数を1増やす。上限に達していればFeedbackLimit
async function countOne() {
  const over = () => new FeedbackLimit("今日はフィードバックの受け付けが上限に達しました。明日になるとまた送れます");
  if (!db) {
    if (localDay !== today()) [localDay, localCount] = [today(), 0];
    if (localCount >= DAILY_LIMIT) throw over();
    localCount++;
    return;
  }
  try {
    await db.send(new UpdateItemCommand({
      TableName: table,
      Key: { user: { S: "feedback" }, item: { S: `day#${today()}` } }, // 利用者のIDは使わず、アプリ全体で1件
      UpdateExpression: "ADD #n :one SET #x = if_not_exists(#x, :x)",
      ConditionExpression: "attribute_not_exists(#n) OR #n < :limit",
      ExpressionAttributeNames: { "#n": "count", "#x": "expires" },
      ExpressionAttributeValues: {
        ":one": { N: "1" }, ":limit": { N: String(DAILY_LIMIT) }, ":x": { N: String(Math.floor(Date.now() / 1000) + 7 * 86400) },
      },
    }));
  } catch (e) {
    if (e.name === "ConditionalCheckFailedException") throw over();
    throw e;
  }
}

// 画面から届いた値を確かめる
export function normFeedback(body) {
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) throw new FeedbackError("内容を入力してください");
  if (text.length > MAX_TEXT) throw new FeedbackError(`内容は${MAX_TEXT}文字までです`);
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (email && (email.length > 200 || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email))) {
    throw new FeedbackError("メールアドレスの形が正しくありません");
  }
  // 不具合を調べるための情報。画面が自動で付ける。長さだけ制限する
  const short = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
  const env = { version: short(body.env?.version, 60), screen: short(body.env?.screen, 30), agent: short(body.env?.agent, 300) };
  return { text, email, env };
}

export async function sendFeedback({ text, email, env }) {
  await countOne();
  const lines = [
    text,
    "",
    "----",
    `返信先: ${email || "(なし)"}`,
    `バージョン: ${env.version || "(不明)"}`,
    `画面: ${env.screen || "(不明)"}`,
    `ブラウザ: ${env.agent || "(不明)"}`,
  ];
  if (!ses) {
    console.error(`フィードバック (FEEDBACK_TO がないので送らずに記録だけします)\n${lines.join("\n")}`);
    return;
  }
  const subject = `[Route Prep] フィードバック: ${text.replace(/\s+/g, " ").slice(0, 40)}`;
  await ses.send(new SendEmailCommand({
    FromEmailAddress: from,
    Destination: { ToAddresses: [to] },
    ReplyToAddresses: email ? [email] : undefined,
    Content: { Simple: { Subject: { Data: subject, Charset: "UTF-8" }, Body: { Text: { Data: lines.join("\n"), Charset: "UTF-8" } } } },
  }));
}
