# AWSで動かす際の検討事項

作成日: 2026-12-12、更新日: 2026-12-13（初期をサーバーレス構成に変更）

ローカルで動いているプロトタイプをAWS上で公開する場合に、決めること・変えることをまとめる。未確認の項目には「要確認」と書いた。

## 1. 現在の構成（ローカル）

| 要素 | 実体 | 備考 |
|---|---|---|
| 画面 | `index.html` 1ファイル | Leafletを使用。サーバーが配信 |
| APIサーバー | `server.js`（Node.js、依存は `@anthropic-ai/sdk` のみ） | `127.0.0.1:5173` で待ち受け |
| 経路計算 | BRouter 1.7.10 のコンテナ（`compose.yaml`） | `127.0.0.1:17777`。プロファイルは `profile.brf` |
| 地図データ | `brouter/segments4/` のrd5ファイル16個、345MB | `brouter/download-segments.sh` で取得 |
| 峠・林道の一覧 | `features.json` | `features/build.sh` が日本全体のOSMデータ（2.4GB）から生成 |
| AI | Claude API（既定は `claude-sonnet-5-5`）。ツールは経路計算、地名検索、峠・林道検索、ウェブ検索 | `ANTHROPIC_API_KEY` を `.env` から読む。モデルは環境変数 `CLAUDE_MODEL` で変えられる |

外部サービスへの依存は次のとおり。

| 用途 | 現在の接続先 | 公開時の扱い |
|---|---|---|
| 地図タイル | tile.openstreetmap.org | 置き換えが必要（4章） |
| 航空写真 | 国土地理院 seamlessphoto | 出典表示があれば継続可（要確認: 利用規約の最新版） |
| 地名検索 | Nominatim公開サーバー、国土地理院の住所検索 | Nominatimは置き換えが必要（4章） |

## 2. 構成案

初期は利用者がかなり少ない前提で、アクセスがない時間に費用がかからないサーバーレス構成を基本にする。コースはブラウザ内に置き、データベースは持たない。

### 2.1 初期の構成（サーバーレス）

| 役割 | AWSサービス | 補足 |
|---|---|---|
| 画面の配信 | S3 + CloudFront | `index.html`、`flyover.html`、`fit.js` などの静的ファイル。GPXとFITの書き出しはブラウザ内で完結している |
| API | Lambda Web Functions（Node.js） | `server.js` の `http.createServer` をほぼそのまま動かせる。CloudFrontの `/api/*` をここへ転送する |
| 経路計算 | Lambda（コンテナイメージ）+ Lambda Web Adapter | BRouterの `RouteServer` をそのまま起動する。rd5をイメージに含める。常時起動のサーバーに置く案もある（下記の案2） |
| Claude | 3章で選ぶ | |
| ログイン | Cognito | AIへの依頼に費用がかかるため、公開するなら必須 |
| ルートの保存 | なし | ブラウザ内に置く。サーバー側には持たない |
| 地図タイル・地名検索 | Amazon Location Service | 4章 |
| Claudeの認証 | Workload Identity Federation（WIF） | APIの実行ロールで認証し、APIキーを持たない（3章） |
| 秘密情報 | SSM Parameter Store（SecureString）またはSecrets Manager | WIFを使わずAPIキーにする場合や、StripeのWebhookの署名シークレット（11章）を置く場合 |
| 回数制限 | CloudFrontのWAF（IP単位のレート制限） | 4章7項 |

CloudFrontは定額プランのFree（月額0ドル、100万リクエストと100GBまで）を使う。WAFのIP単位のレート制限、Route 53のホストゾーン、証明書が含まれ、超過しても追加料金はかからない（[CloudFront flat-rate pricing plans](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html)）。

ただしAWSの無料利用枠（Free Tier）を使っているアカウントは定額プランを契約できない。2025-07以降に作ったアカウントで、6か月のクレジット付きの無料プランを選んでいる場合は、有料プランに切り替える必要があり、残りのクレジットは使えなくなる。従来のLambdaの毎月の無料枠（40万GB秒）は有料プランでも使える。

#### APIをLambda Web Functionsに置く理由

Lambda Web Functionsは2026-10に一般提供になった、HTTPサーバーをそのまま動かす形のLambdaで、東京リージョンで使える。従来のLambda（Event Functions）と比べて次の点がこのアプリに合う。

- Node.jsのHTTPサーバーをそのまま起動できる。待ち受けアドレスを環境変数 `AWS_LAMBDA_HTTP_ENDPOINT` から読むように変えるだけで、ハンドラーへの書き換えは要らない。
- 応答を流し続けられる。`/api/chat` の1行1JSONの途中経過はそのまま届く。1回の要求の上限は `timeoutSeconds` で決まり、最大900秒（既定は30秒）。
- 1つの実行環境が複数の要求を同時に処理する。AIへの依頼は大半がClaudeの応答待ちで、待っている間のCPUは課金されない。
- アクセスがなければ実行環境は0になる。最初の要求では起動を待つが、Nodeの起動と `features.json`（1.9MB）の読み込みだけなので短い。
- エンドポイントごとに秒間リクエスト数（`rateLimit`）と実行環境数の上限（`maxEnvironments`）を設定できる。

制約は次のとおり。

- 使える言語はNode.jsとPython（プレビュー）だけで、Javaは動かない。BRouterは別に置く必要がある。
- アーキテクチャはArm64のみ。`server.js` の依存は `@anthropic-ai/sdk` だけでネイティブモジュールがないので問題ない。
- 環境変数はリビジョンごとに固定され、変えるときは新しいリビジョンを作る。
- 料金は要求数（100万件あたり0.30ドル）、動いている間のCPU時間（東京で1vCPU秒あたり0.0000322ドル）、実行環境が存在する間のメモリ（東京で1GB秒あたり0.0000043ドル）。従来のLambdaにある毎月の無料枠は、料金ページに記載がない。
- エンドポイントのドメインは誰でも到達できる。CloudFrontのOAC（`IamAuth`）で署名付きの要求だけを受けるようにする。CloudFrontからPOSTを送るときにブラウザ側で本文のハッシュを付ける必要があるか（従来の関数URLでは必要）は、構築時に確認する。

従来のLambda（関数URL）でも応答を流すことはできるが、ハンドラー形式への書き換えか、Lambda Web Adapterの同梱が要る。Web Functionsが使えるうちはそちらを選ぶ。

#### BRouterの置き場所

BRouterはJavaの常駐プロセスで、rd5をローカルのファイルとして読む。Web Functionsでは動かないので、次の2案から選ぶ。

Amazon Location Serviceの経路計算に置き換えることはできない。自転車向けの移動手段がなく（要確認: 現行Routes APIの対応状況）、トンネル回避や歩道の除外のような独自の重み付けも指定できない。

案1: Lambda（コンテナイメージ）

- BRouterの `RouteServer`、JRE、rd5（345MB）、`profile.brf` を1つのイメージにまとめ、Lambda Web Adapterで関数URLの要求を `RouteServer` に渡す。イメージの上限は10GBなので収まる。
- 関数URLは `AWS_IAM` 認証にし、APIのWeb Functionの実行ロールだけに呼び出しを許可する。APIからはSigV4で署名して呼ぶ（署名用の依存が1つ増える）。
- 長いルートの応答が6MBを超えうるので、Lambda Web Adapterは応答ストリーミング（最大200MB）で動かす。
- 関数のタイムアウトで1回の計算時間を、予約同時実行数で同時に計算する数を制限できる（4章7項）。
- 費用は計算した時間だけかかる。メモリ2GBで1回7秒なら14GB秒で、従来のLambdaの無料枠（毎月40万GB秒）で約2.8万回計算できる。

案2: 常時起動の小さなサーバー（Lightsail）

- Lightsailの2GBプラン（IPv4付きで月12ドル）にBRouterのコンテナを置く。`compose.yaml` をほぼそのまま使える。Web FunctionsはVPCを通さない場合「公開IPv4の宛先に直接接続する」と説明されていて、IPv6への接続は記載がないので、IPv6だけのプラン（月10ドル）は避ける。
- 起動待ちがなく、応答は常に一定になる。
- 外部に公開することになるので、リバースプロキシでHTTPSにし、APIだけが知る固定のトークンを確認する。Web Functionsの送信元IPは固定できないため、IPアドレスでは制限できない。

起動にかかる時間を手元で測った結果は次のとおり（2026-12-13、クラウドの作業環境、関東のrd5を1ファイル、ページキャッシュを消してから起動。高尾から奥多摩駅までの54.6km）。

| CPU | 待ち受け開始まで | 1回目の計算 | 2回目 | 3回目 |
|---|---|---|---|---|
| 1コア | 0.2秒 | 8.7秒 | 8.4秒 | 5.0秒 |
| 2コア | 0.2秒 | 6.2秒 | 5.2秒 | 5.1秒 |

BRouterはrd5を起動時に全部読むのではなく、計算に必要な部分をその都度読む。Javaの起動自体は短く、起動直後の数回の計算が1〜4秒ほど長くなる程度だった（JITコンパイルが進むまでの遅れを含む）。計算時間はこの作業環境での値で、AWS上のCPUでは変わりうる。ただしLambdaではイメージの取得とファイルの初回読み込みが加わる。この遅れはAWS上で測っていない。

初期は案1で始め、AWSで起動直後の待ち時間を測る。ルートを引く操作の反応が許容できなければ案2に移す。APIからBRouterへの接続先を環境変数（例えば `BROUTER_URL`）で渡すようにしておけば、切り替えはその値と認証方法の変更だけで済む。

### 2.2 利用者が増えた場合

同時に計算する人が増え、Lambdaの起動待ちが目立つようになったら、BRouterを案2に移すか、ECS Fargateに移す。APIはWeb Functionsのままでよい。ルートの保存や利用者ごとの回数制限をサーバー側で扱う段階になったら、DynamoDBを追加する。

### 2.3 自分や仲間内だけで使う場合

EC2を1台（またはLightsail）立てて、NodeとBRouterを同居させる。`docker compose` をそのまま使える。アクセス制限（Basic認証やIP制限など）は必ず入れる。

## 3. Claudeの呼び出し方

AWS経由にするか、Anthropicへ直接つなぐかで、使える機能が変わる。

| 接続先 | ウェブ検索 | 拒否時の自動フォールバック | 認証 |
|---|---|---|---|
| Anthropic API（現在） | 使える | 使える | WIF（第1候補）またはAPIキー |
| Claude Platform on AWS | 使える | 未確認（SDK側の仕組みで代替） | AWSの認証 |
| Amazon Bedrock | 使えない | 使えない | IAMロール |

- 現在のコードは、ウェブ検索（`web_search_20260318`）とサーバー側のフォールバック（`fallbacks: "default"`）を使っている。Bedrockへ移すとウェブ検索の機能がなくなり、フォールバックはSDKのミドルウェアに書き換える必要がある。
- ウェブ検索を残すなら、Anthropic APIのままにするか、Claude Platform on AWSを選ぶ。
- 上の表はClaude Codeに同梱された資料（2026-11時点）による。移行時に公式ドキュメントで再確認する。

### Anthropic APIの認証

APIキーは使わず、Workload Identity Federation（WIF）を第1候補にする。APIのWeb Functionの実行ロール（IAMロール）が、AWSのSTSから署名付きのトークン（JWT）を受け取り、それをAnthropicの短期間のアクセストークンに交換する。保管や更新の必要な秘密情報がなくなる（[Authentication](https://platform.claude.com/docs/en/manage-claude/authentication)、[Use WIF with AWS](https://platform.claude.com/docs/en/manage-claude/wif-providers/aws)、2026-12-13に確認）。

AWS側の準備

- IAMの「Account settings」で「Outbound web identity federation」を有効にする。既定では無効で、無効のままだとトークンの取得が `OutboundWebIdentityFederationDisabledException` で失敗する。
- 同じ画面に出るアカウント固有の発行元URL（`https://<uuid>.tokens.sts.global.api.aws`）を控える。
- APIの実行ロールに `sts:GetWebIdentityToken` を許可する。

Anthropic側の準備（Claude Consoleで組織の管理者が行う）

- 「Connect workload」でAWSを選ぶと、次の3つがまとめて作られる。
  - サービスアカウント（`svac_...`）: 人ではない利用者。メールアドレスもログインも持たない
  - 発行元（`fdis_...`）: 上で控えたSTSの発行元URLを登録する
  - ルール（`fdrl_...`）: トークンの `sub`（呼び出し元のロールのARN）がAPIの実行ロールと一致し、`aud` が `https://api.anthropic.com` のときだけ、サービスアカウントとして認める。ARNは前方一致なので、ロール名まで正確に書く
- サービスアカウントを、使うワークスペースのメンバーにしておく。

アプリ側の変更

- STSの `GetWebIdentityToken`（audienceは `https://api.anthropic.com`、署名はRS256）でトークンを取得する関数を作り、SDKの資格情報として渡す。SDKは期限が近づくとこの関数を呼び直してトークンを更新する。STSはリージョンのエンドポイントを使う（東京なら `ap-northeast-1`）。
- 環境変数として、ルールID（`ANTHROPIC_FEDERATION_RULE_ID`）、組織ID（`ANTHROPIC_ORGANIZATION_ID`）、サービスアカウントID（`ANTHROPIC_SERVICE_ACCOUNT_ID`）、必要ならワークスペースID（`ANTHROPIC_WORKSPACE_ID`）をリビジョンに設定する。いずれも秘密情報ではない。
- 依存にAWS SDKのSTSクライアントが加わる。公式の手順にはPythonの例しかないので、TypeScript（Node）のSDKで取得関数を渡す書き方は実装時に確認する。
- `ANTHROPIC_API_KEY` が設定されているとWIFより優先され、WIFが使われない。WIFに切り替えたら、実行環境からこの変数を消す。

注意点

- 交換に失敗すると、理由によらず401の `authentication_error`（`Authentication failed`）が返る。原因はConsoleの認証履歴で確認する。よくある原因は、登録した発行元URLとトークンの `iss` の不一致。
- 発行されるアクセストークンの有効期間は、ルールの `token_lifetime_seconds`（ウィザードの既定は600秒）と、元のJWTの残り時間の2倍のうち短いほう。
- 安全性はAWS側の資格情報に依存する。実行ロールに `sts:GetWebIdentityToken` を与える範囲は、このWeb Functionだけにする。

2.3のEC2でも、インスタンスに付けたIAMロールで同じようにWIFを使える。

APIキーは第2候補とする。WIFの設定がうまくいかない場合や、ローカルでの開発などAWS以外の環境で動かす場合に使う。AWS上でキーを使うときは、Parameter StoreのSecureStringかSecrets Managerに置き、実行ロールで起動時に読む。

### モデル名の指定

モデル名はコードやコンテナイメージに書かず、実行環境から渡す。`server.js` は環境変数 `CLAUDE_MODEL` を読み、未設定のときだけ既定値（`claude-sonnet-5-5`）を使う。

- Lambda Web Functionsでは、リビジョンの環境変数 `CLAUDE_MODEL` に書く。秘密情報ではないので環境変数でよい。
- モデルを変えるときは、環境変数だけを変えた新しいリビジョンを作る。コードの作り直しは要らない。リビジョンを切り替えるときは、他の環境変数も全部指定し直す必要がある。
- EC2で動かす場合は、値をSSM Parameter Storeに置き（例: `/cycling-planner/claude-model`、種類はString）、起動スクリプトで `aws ssm get-parameter` の結果を環境変数に入れてからNodeを起動する。
- 接続先によってモデルIDの書き方が変わる（Bedrockでは `anthropic.claude-sonnet-5-5`）。接続先を変えるときはこの値も合わせて変える。
- 思考量の設定（`effort: "high"`）はSonnet 5.5に合わせて `server.js` に書いてある。別のモデルにするときは、この値も見直す。

## 4. 公開前に変える必要があるもの

1. OpenStreetMapのタイルサーバーとNominatimの公開サーバーは、利用規約上、サービスの本番利用には使えない。Amazon Location Serviceの地図と場所検索、または有償のタイル提供サービスに置き換える。
2. CloudFrontは、オリジンからの応答が既定で30秒途切れると接続を切る。AIへの依頼は計算中に30秒以上無音になることがあるので、定期的に空行を送る処理を `/api/chat` に足すか、オリジンの応答タイムアウトを延ばす。
3. ログインと、利用者ごとのAI依頼の回数制限を入れる。現在は誰でも `/api/chat` を呼べる。
4. サーバーの待ち受けアドレスを、Lambda Web Functionsでは `AWS_LAMBDA_HTTP_ENDPOINT` の値に、コンテナでは外から受けられる設定に変える。BRouterの接続先（現在は `localhost:17777` で固定）も環境変数で渡せるようにする。
5. `index.html` が読み込むLeafletをunpkg.comから取得している。自前で配信するか、SRI（改ざん検知）を付ける。
   また、画面はNodeが配信しているので、S3に置く形に変える。`/flyover?wp=...` のように拡張子のないURLは、CloudFront Functionsで `flyover.html` に置き換えるか、S3のオブジェクトにContent-Typeを設定する。
6. AIへの依頼中に実行環境が入れ替わると、その依頼は失われる。Lambda Web Functionsは新しいリビジョンへ切り替えるときや実行環境を減らすとき、処理中の要求を待つが、完了は保証されない。デプロイは利用の少ない時間に行い、画面側では途中で切れた依頼をやり直せるようにする。
7. 経路計算には距離の上限と回数制限がない。`/api/route` は誰でも呼べ、`/flyover?wp=緯度,経度;緯度,経度` のURLを開くだけでも同じ計算が走る（AIの `plan_route` も同じ処理）。地点数は2〜40個、緯度経度は範囲内に制限しているが、遠い地点を並べるとBRouterは1回で最大300秒（`brouter/Dockerfile` の `maxRunningTime`）計算する。APIサーバーは120秒で待つのをやめるが、BRouter側は計算を続けうる。この依頼を繰り返すだけでBRouterを占有できるので、公開前に次を入れる。
   - 地点間の直線距離の合計に上限を設ける（例えば300km）
   - 利用者またはIPごとの回数制限（AWS WAFのレートベースルールでもよい）
   - BRouterへの同時計算数を制限し、超えた依頼は待たせるか断る

   2.1の構成では、次の設定で対応できる。
   - 回数制限: CloudFrontのWAFのIP単位のレート制限と、Web Functionsのエンドポイントの `rateLimit`。利用者ごとの回数を数えるには保存先が要るので、必要になった時点でDynamoDBを検討する
   - 同時計算数: BRouterのLambdaの予約同時実行数。案2のサーバーでは `RouteServer` の最後の引数（現在は4）
   - 1回の計算時間: BRouterのLambdaのタイムアウト（例えば60秒）。300秒の `maxRunningTime` より先に打ち切られる
   - 距離の上限はAPIのコードに入れる

   現在のサーバーは `127.0.0.1` でしか待ち受けていないので、自分の端末で使う限りは問題ない。

## 5. データの管理

### 5.1 実行時に必要なもの

| データ | サイズ | 使う場所 | 更新の目安 |
|---|---|---|---|
| `features.json` | 1.9MB（峠1,556件、林道18,714本） | API（起動時に読み込む） | 数か月に1回 |
| rd5ファイル | 345MB | BRouter | 数か月に1回。配布元はほぼ毎日更新 |
| `profile.brf` | 数十KB | BRouter | コードと同じ周期 |

日本全体のOSMデータ（2.4GB）は `features.json` を作るための材料で、実行時には使わない。定期ジョブの中でダウンロードして使い捨てる。Geofabrikから毎日取得できるので、保管は必須ではない。

### 5.2 配布方法の選択肢

案A: 配布物に含める

- 月1回、EventBridge SchedulerからCodeBuildを起動する。ジョブがデータを取得・生成し、`features.json` をAPIのzipに、rd5と `profile.brf` をBRouterのイメージに含めて、新しいリビジョンとイメージを登録する。
- 実行中の関数が外部のデータ置き場に依存しない。コードとデータの組がリビジョンやイメージのタグで決まり、前の版に戻すだけで復旧できる。
- データだけを変えたいときもビルドとデプロイが必要になる。ただしジョブで自動化するので手間は変わらない。

案B: S3に置いて起動時に取得する

- 定期ジョブが `s3://バケット/data/2026-12-12/` のように日付つきの場所へデータを置く。
- 「現在の版」を示す日付をSSM Parameter Storeに1つ持つ。起動時にその値を読み、該当の版を取得する。rd5はローカルのディスク（Lambdaでは `/tmp`）へコピーする。
- アプリを再デプロイせずにデータだけ差し替えられる。起動処理とS3の権限設定が増える。

EFSで共有する方法は、LambdaをVPCに入れる必要があり、この規模では構成が複雑になるだけなので採らない。

### 5.3 どちらを選ぶか

2.1のサーバーレス構成では案Aにする。Lambdaは利用がなければ実行環境が消え、次の要求で起動し直す。案Bでは起動のたびにrd5（345MB）をS3から取得することになり、BRouterの起動待ちがその分長くなる。

案Bが有利になるのは、常時起動のサーバー（2.1の案2、ECS Fargate）で、次のようなコードと別の周期で変わるデータを入れる場合に限られる。

- 交通量センサスなど、経路の重み付けに使う追加データ
- 利用者の走行記録を集計した人気度のデータ
- 通行止め情報のように鮮度が重要なデータ

## 6. 費用の目安

2.1の構成で、利用者が数人から十数人、AIへの依頼が月300回、経路計算が月3,000回程度の場合の目安。単価は2026-12時点の公開情報で、1ドル150円で換算した。

| 項目 | 月額の目安 | 根拠 |
|---|---|---|
| CloudFront（WAF、Route 53のホストゾーン、証明書を含む） | 0円 | 定額プランのFree。100万リクエスト、100GBまで |
| S3 | ほぼ0円 | 静的ファイルは数MB。定額プランにS3の利用分の割引も付く |
| API（Lambda Web Functions） | 数十〜数百円 | 要求数とCPU時間はごく少ない。実行環境が残っている間のメモリ課金が主になる（1GBの環境が月100時間残ると約230円） |
| BRouter（案1: Lambda） | 0円 | 1回7秒、2GBとして月4.2万GB秒。従来のLambdaの無料枠（月40万GB秒）に収まる |
| BRouter（案2: Lightsail） | 約1,800円 | 2GBプラン、IPv4付きで月12ドル |
| BRouterのイメージ（ECR） | 約10円 | 1GB未満 |
| 秘密情報 | 0〜60円 | WIFならClaude用は不要。置く場合はParameter Store（標準）なら0円、Secrets Managerなら1件0.40ドル |
| Cognito | 0円 | 月1万人までは無料枠 |
| Amazon Location Service | 利用量しだい | 地図表示と場所検索の従量課金。4章1項の置き換え先を決めてから見積もる |
| Claude API | 利用量しだい | 費用の大半はここになる |

CloudFrontを0円とする前提は、アカウントが有料プランであること（2.1）。無料プランのまま従量課金で使う場合は、WAFのWeb ACLとルール、Route 53のホストゾーンの料金が別にかかる。

案1を選べば、AWSの費用は利用が少ない間ほぼ0円で、Claude APIの利用料だけが残る。案2を選んでも月2,000円程度に収まる。

Claude APIの利用料を左右するのは次の点。

- 1回の依頼でAIは複数回応答し、経路計算の結果を毎回読み込む。ウェブ検索を使うと、検索回数ごとの課金と検索結果分の入力トークンが加わる。
- 抑える手段は、利用者ごとの依頼回数の上限、ウェブ検索の回数制限（現在は応答1回につき3回まで）、AIの試行回数の上限（現在は依頼1回につき20回まで）。プロンプトキャッシュは導入済みで、同じ依頼の2回目以降の応答と、5分以内に続く依頼では、入力の大半が割引料金になる。
- 想定外の利用に備えて、Anthropic側の利用上限とAWSの予算アラートを設定しておく。

利用者が増えたときに費用が伸びるのは、Claude API、Amazon Location Service、Web Functionsのメモリ課金の順と見込む。CloudFrontは定額プランの上限（100万リクエスト）に近づいたら上位のプランに変える。

## 7. セキュリティとプライバシー

- Claudeの認証はWIFにし、APIキーを持たない（3章）。APIキーを使う場合は、Parameter StoreのSecureStringかSecrets Managerに置き、APIの実行ロールで起動時に読む。コードやリビジョンの環境変数に直接書かない。
- APIのWeb Functionのエンドポイントは `IamAuth` にし、CloudFrontのOACで署名した要求だけを受ける。`ApplicationManaged` にするとCloudFrontとWAFを通らない直接の要求を受けてしまう。
- BRouterは誰でも呼べる状態にしない。案1では関数URLを `AWS_IAM` 認証にしてAPIの実行ロールだけに許可し、案2ではHTTPSとトークンの確認を入れる。
- 入力検証（地点数、緯度経度、メッセージ長、本文サイズ上限）は `server.js` に実装済み。
- 3D走行イメージ（`flyover.html`）は、URLの `name=` で渡したルート名と経路計算のエラー文を `textContent` で画面に入れていて、HTMLとしては解釈されない。表示処理を変えるときも `innerHTML` に渡さない。
- ウェブ検索の結果はAIへの入力に入る。ページに仕込まれた指示にAIが従う余地はあるが、AIにできる操作はルートの書き換えだけに限っている。ツールを増やすときはこの前提を見直す。
- 利用者のルートや自宅付近の座標は個人情報になりうる。アクセスログやアプリのログに座標や依頼文をそのまま残さない。保存する場合は保管期間と削除手段を決める。
- 現在、依頼文と地点の座標はAnthropicへ、検索語はNominatimと国土地理院へ送られる。公開時は利用規約とプライバシーポリシーに明記する。

## 8. ライセンスと出典表示

- OpenStreetMapのデータ（地図、経路、`features.json`）はODbL。画面に出典を表示する。派生データベースを公開・配布する場合の扱いは要確認。
- BRouterはMITライセンス。プロファイルは同梱の `trekking.brf` を元にしている。
- 国土地理院のタイルは出典表示が必要。
- Geofabrikの配布データはOSMと同じ条件。

## 9. 移行の順番

1. `server.js` の待ち受けアドレスとBRouterの接続先を環境変数で変えられるようにし、画面の配信をNodeから切り離す。
2. BRouterのイメージ（Lambda Web Adapter入り）を作り、Lambdaに置いて起動直後の待ち時間を測る。許容できなければ2.1の案2にする。
3. APIをLambda Web Functionsに置き、CloudFront（定額プランのFree）、S3、WAFのレート制限をつなぐ。ストリーミングのタイムアウトを確認する。
   Claudeの認証はWIFで設定する（3章）。
4. データを配布物に含める定期ジョブを作る（5章）。
5. 地図タイルと地名検索を置き換える。
6. ログインと回数制限を入れる。
7. Claudeの接続先（3章）を決める。変えない場合は作業なし。

## 10. 未決事項

- 公開範囲（2.1の公開か、2.3の仲間内だけか）
- BRouterをLambdaに置くか、常時起動のサーバーに置くか（2.1。AWS上で起動待ちを測ってから決める）
- Claudeの接続先（ウェブ検索を残すかどうかで決まる）
- ログインの方式（Cognitoの独自アカウントか、外部IDとの連携か。11章の案ではGoogleログイン）
- 有料にするか、するなら料金体系（11章）
- 走行データや交通量データを取り込むか（取り込むならデータの配布方法を5.3で見直す）
- 構成をコードで管理する手段（CDKなど）

## 11. ログインと課金の検討メモ（2026-12-13）

まだ先の話で、方針を決めたものではない。できるだけ手軽に作り、個人情報をできるだけ持たない前提で考えた案。

### ログイン

- CognitoのユーザープールにGoogleログインをつなぐ。パスワードは扱わない。
- アプリが使うのは利用者ごとの固定ID（Cognitoの `sub`）だけにする。メールアドレスなどの属性はCognito側に置かれるので、アプリのDBには入れない。Cognitoに取り込む属性も必要最小限にする（要確認: Googleからの属性の対応付けをどこまで減らせるか）。

### 課金

- Stripe Checkoutで支払い画面を、Customer Portalで解約やカード変更の画面を用意する。どちらも自前で作らない。
- カード情報はStripeだけが持つ。メールアドレスもStripeの支払い画面で入力され、Stripe側に残る。
- 契約状態はStripeのWebhookで受け取り、DBを更新する。Webhookを受ける口はAPIのWeb Functionに足す。
- Webhookはログインなしで外から呼ばれるので、Cognitoの認証では守れない。偽のイベントで契約状態を書き換えられないよう、次を守る。
  - `Stripe-Signature` ヘッダーをWebhookの署名シークレットで検証する。署名シークレットはParameter StoreかSecrets Managerに置く（7章）
  - 検証には加工前の本文が要るので、本文をJSONとして読み込む前に検証する
  - `/api/*` に入れるログイン確認から、Webhookの経路を外す
- CloudFrontのOAC経由のPOSTで本文のハッシュが必要な場合（2.1で構築時に確認するとした点）、ブラウザからの要求は画面側で付けられるが、Stripeからの要求には付けられずWebhookが届かない。その場合はWebhookだけを別の口（`ApplicationManaged` の別の関数など）で受ける。

### DB

これまでの「データベースは持たない」方針から、課金と回数制限のためだけの最小限のDBを持つ形に変わる。

- DynamoDBに利用者1人につき1件、次の項目だけを持つ。
  - ログインID（Cognitoの `sub`）
  - Stripeの顧客ID
  - 契約状態
  - AIの利用回数
- 氏名やメールアドレスは保存しない。保存しなくても動く。
- 利用回数は、4章7項の利用者ごとの回数制限にもそのまま使う。
- ルートの保存はブラウザ内のままにする。このDBに経路や座標は入れない。

費用はこの規模ならDynamoDBのオンデマンド課金でほぼ0円と見込む（要確認）。個人情報はGoogle、Cognito、Stripeに分かれて残るので、7章のとおり利用規約とプライバシーポリシーには送り先として明記する。
