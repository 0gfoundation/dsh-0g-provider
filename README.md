# dsh-0g-provider

English | [中文](README_CN.md)

The official [0G Private Computer](https://pc.0g.ai) model provider for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (dsh). Install it and set `ZG_API_KEY`, and every chat model that 0G's router serves shows up as a model source in dsh. You don't write any YAML.

- The model list comes from 0G's public catalog each time dsh starts, so new models appear without a plugin update and retired ones disappear.
- Requests are sent as OpenAI chat completions to `https://router-api.0g.ai/v1`.
- The key is read from the `ZG_API_KEY` environment variable at request time. It is never written to any config file.

Requires dsh `0.3.0-rc.3` or later and Node.js 22 or later. The plugin uses dsh's own `@deepseek-ai/dsh-llm-pi-ai` and `@deepseek-ai/schemastery` (peer dependencies, supplied by dsh).

## Install

Plugins are installed per profile, so name the profile you use, e.g. `web` (Web UI) or `headless`:

```sh
dsh plugin --profile web add @0gfoundation/dsh-0g-provider
```

Repeat for each profile that should have 0G models.

Then set your key (create one at [pc.0g.ai](https://pc.0g.ai)):

```sh
export ZG_API_KEY=...
```

Instead of the environment variable, you can enter the key on the **0G Private API** card under **Settings → Models** in the dsh Web UI. dsh stores it in its own credential store under the name `ZG_API_KEY`, not in any config file.

## The 0G card

The plugin adds a **0G Private API** card under **Settings → Models**. A red dot means no key was found, a green dot means one is set.

- **API key:** see above.
- **Models:** empty by default, and that's expected. The model list comes from 0G's catalog and is chosen in the chat box, not on the card. Add an entry here only to change one model (**Fetch available models** lists 0G's models to pick from, so you don't have to type an id): an entry with a catalog model's id changes just the fields you fill in (for example its context window), and every other model stays as the catalog has it. An entry whose id isn't one of 0G's chat models is ignored, so ticking everything in **Fetch available models** (which also lists image, speech and other models) doesn't add them to the chat box.
  Two things to know about this list, both from dsh's own form: **Update list** saves the ticked models as a snapshot, which keeps overriding those models' sizes even if 0G later changes them; and a list left customized but empty (for example after adding a blank row and deleting it) can't be saved. In both cases, click **Restore defaults** next to **Models** to go back to the catalog.
- **Advanced settings → API protocol:** only OpenAI Chat Completions, the one protocol every 0G chat model supports.
- **Advanced settings → Base URL:** filled in with the router in use (`ZG_BASE_URL`, or the production router). Changing it here overrides `ZG_BASE_URL`.

## Choose a model

Pick a model under **0G Private API** in the model selector of the chat box. That's where models are chosen; the card doesn't list them. For the headless app, which has no model flag, set the default model in `$DSH_HOME/cordis.patch.yml`:

```yaml
- id: agent-default-model
  config:
    provider: 0g
    model: glm-5.3-flash
```

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `ZG_API_KEY` | (none) | Your 0G API key. Without it, requests fail with `MISSING_CREDENTIAL`. |
| `ZG_BASE_URL` | `https://router-api.0g.ai/v1` | Router endpoint, e.g. a staging router. A Base URL saved on the 0G card takes precedence. |

## Network requests

- **Model catalog:** `GET {ZG_BASE_URL}/models` once at startup. It's public, so no key is sent, and it times out after 10 seconds. If it fails, the plugin uses the cached list (see below) and retries every 5 minutes until it succeeds.
- **Inference:** `POST {ZG_BASE_URL}/chat/completions` (sent by dsh) with your key, plus `X-Title: DeepSeek Harness` and `HTTP-Referer: https://github.com/deepseek-ai/deepseek-harness`. The router recognises requests from dsh by dsh's own User-Agent; these two headers are sent as well but don't affect its statistics today.

## Files written

- Saving the 0G card writes your changes to the profile's `cordis.patch.yml` and the key to dsh's credential store, both managed by dsh.
- `$DSH_HOME/cache/0g-models.json` (`~/.dsh/cache/0g-models.json` when `DSH_HOME` is unset): the last model list fetched and the router it came from. The cache is written to a temporary file first and then renamed into place. It holds model ids and sizes only, never the key. The cache is used only when the catalog can't be reached, and only if it came from the same `ZG_BASE_URL`.

If the catalog can't be reached and there is no cache, the plugin prints a warning to stderr and doesn't register the route until the catalog answers.

## Trust mode

This plugin doesn't set a trust mode and has no encryption controls. Requests use your API key's default. To use `private` (TEE), set it on the API key at [pc.0g.ai](https://pc.0g.ai), or add an `X-0G-Provider-Trust-Mode` request header through your own dsh configuration.

## Uninstall

```sh
dsh plugin --profile web remove @0gfoundation/dsh-0g-provider
```

Use the profile you installed into. Removing the package also removes its configuration layer. Delete `$DSH_HOME/cache/0g-models.json` if you want the cache gone too.

## Development

```sh
npm test   # model mapping, cache and card-merge tests (node:test)
```

To try a local checkout, run `npm pack`, then `dsh plugin --profile <name> add ./0gfoundation-dsh-0g-provider-<version>.tgz`.

## Author

0G Foundation

## License

MIT, © 0G Foundation. See [LICENSE](LICENSE).
