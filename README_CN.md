# dsh-0g-provider

[English](README.md) | 中文

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（dsh）的 [0G Private Computer](https://pc.0g.ai) 官方模型提供方插件。装上并设好 `ZG_API_KEY`，0G Router 提供的所有对话模型就会作为一个模型来源出现在 dsh 里，不用手写任何 YAML。

- 模型列表在 dsh 每次启动时从 0G 的公开目录读取：新模型不用升级插件就会出现，下线的模型会消失。
- 请求以 OpenAI chat completions 格式发往 `https://router-api.0g.ai/v1`。
- key 在发请求时才从环境变量 `ZG_API_KEY` 读取，不写进任何配置文件。

需要 dsh `0.3.0-rc.3` 或更高版本、Node.js 22 或更高版本。插件用到 dsh 自带的 `@deepseek-ai/dsh-llm-pi-ai` 和 `@deepseek-ai/schemastery`（peer 依赖，由 dsh 提供）。

## 安装

插件按 profile 安装，要写明装进哪个 profile，例如 `web`（Web UI）或 `headless`：

```sh
dsh plugin --profile web add @0gfoundation/dsh-0g-provider
```

每个要用 0G 模型的 profile 都装一次。

然后设置 key（在 [pc.0g.ai](https://pc.0g.ai) 创建）：

```sh
export ZG_API_KEY=...
```

也可以不设环境变量，在 dsh Web UI 的「设置 → 模型」里，找到「0G Private API」卡片填入 key。dsh 会以 `ZG_API_KEY` 这个名字把它存进自己的凭据存储，不写进任何配置文件。

## 0G 卡片

插件会在「设置 → 模型」里加一张「0G Private API」卡片。红点表示没找到 key，绿点表示已设置。

- **API key：** 见上文。
- **Models：** 默认是空的，这是正常的。模型列表来自 0G 的目录，在聊天输入框里选，不在卡片里选。只有想改某个模型时才在这里加（「Fetch available models」会列出 0G 的模型供勾选，不用手写 id）：id 和目录里某个模型相同的条目，只改你填的字段（比如上下文长度），其余模型保持目录里的样子。id 不是 0G 对话模型的条目会被忽略，所以在「Fetch available models」里全选（它也会列出图像、语音等模型），也不会把它们加进聊天界面。
  这个列表有两点要注意，都来自 dsh 自己的表单：点「Update list」会把勾选的模型存成一份快照，以后 0G 改了这些模型的尺寸，快照里的旧值仍会覆盖；列表被改成「已自定义但为空」（比如加了一行空模型又删掉）时无法保存。两种情况都点 Models 旁边的「Restore defaults」恢复成目录。
- **Advanced settings → API protocol：** 只有 OpenAI Chat Completions，这是所有 0G 对话模型都支持的协议。
- **Advanced settings → Base URL：** 预填当前用的 Router 地址（`ZG_BASE_URL`，没设时是正式 Router）。在这里改会覆盖 `ZG_BASE_URL`。

## 选择模型

在聊天输入框的模型选择器里，从「0G Private API」下选一个模型。选模型在这里，卡片里不列模型。headless 应用没有选模型的参数，要在 `$DSH_HOME/cordis.patch.yml` 里设默认模型：

```yaml
- id: agent-default-model
  config:
    provider: 0g
    model: glm-5.3-flash
```

## 配置

| 变量 | 默认值 | 作用 |
|---|---|---|
| `ZG_API_KEY` | （无） | 你的 0G API key。没设时请求以 `MISSING_CREDENTIAL` 失败。 |
| `ZG_BASE_URL` | `https://router-api.0g.ai/v1` | Router 地址，例如切到 staging。0G 卡片里保存的 Base URL 优先。 |

## 网络请求

- **模型目录：** 启动时请求一次 `GET {ZG_BASE_URL}/models`。这是公开接口，不发送 key，10 秒超时。失败时用缓存的列表（见下文），之后每 5 分钟重试，直到成功。
- **推理：** dsh 发出 `POST {ZG_BASE_URL}/chat/completions`，带上你的 key，还带 `X-Title: DeepSeek Harness` 和 `HTTP-Referer: https://github.com/deepseek-ai/deepseek-harness` 两个请求头。Router 靠 dsh 自带的 User-Agent 认出请求来自 dsh；这两个头也会发出，但目前不影响统计。

## 写入的文件

- 保存 0G 卡片时，改动写进该 profile 的 `cordis.patch.yml`，key 写进 dsh 的凭据存储，都由 dsh 管理。
- `$DSH_HOME/cache/0g-models.json`（没设 `DSH_HOME` 时是 `~/.dsh/cache/0g-models.json`）：上次拉到的模型列表，以及它来自哪个 Router。写入时先写临时文件再改名。文件里只有模型 id 和尺寸，没有 key。只在目录接口拉不到时使用，并且只用同一个 `ZG_BASE_URL` 拉到的缓存。

目录接口拉不到、又没有缓存时，插件往 stderr 打印一条警告，等目录接口恢复后再注册路由。

## Trust mode

插件不设置 trust mode，也不控制加密传输，请求按你的 API key 的默认设置走。要走 `private`（TEE），可以在 [pc.0g.ai](https://pc.0g.ai) 给 API key 设置，或者在你自己的 dsh 配置里加 `X-0G-Provider-Trust-Mode` 请求头。

## 卸载

```sh
dsh plugin --profile web remove @0gfoundation/dsh-0g-provider
```

profile 要和安装时的一致。卸载包会同时移除它的配置层。如果连缓存也不要，删掉 `$DSH_HOME/cache/0g-models.json`。

## 开发

```sh
npm test   # 模型映射、缓存和卡片合并的测试（node:test）
```

要试本地 checkout：先 `npm pack`，再 `dsh plugin --profile <名称> add ./0gfoundation-dsh-0g-provider-<版本>.tgz`。

## 作者

0G Foundation

## 许可证

MIT，© 0G Foundation。见 [LICENSE](LICENSE)。
