# OpenRouter Model Comparison

A small Node.js app that sends the same prompt to three OpenRouter models in parallel and displays their replies side by side:

- OpenAI GPT-4.1 Mini (`openai/gpt-4.1-mini`)
- Anthropic Claude Sonnet 4 (`anthropic/claude-sonnet-4`)
- Google Gemini 2.5 Flash (`google/gemini-2.5-flash`)

## Run locally

Requires Node.js 18 or newer and an OpenRouter API key.

```sh
export OPENROUTER_API_KEY="your-openrouter-api-key"
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT` to use a different port. The API key stays on the server and is never sent to the browser.

Optional OpenRouter attribution headers:

```sh
export OPENROUTER_SITE_URL="https://your-site.example"
export OPENROUTER_APP_NAME="My Model Comparison"
```

Run the built-in tests with `npm test`.
