const test = require("node:test");
const assert = require("node:assert/strict");
const { createServer, MODEL_LIST } = require("../server");

async function withServer(options, run) {
  const server = createServer(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test("sends the same prompt to all models and returns every response", async () => {
  const requests = [];
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: `Reply from ${body.model}` } }],
    }), { status: 200 });
  };

  await withServer({ apiKey: "test-key", fetchImpl }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "Explain tides." }),
    });
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(requests.length, 3);
    assert.deepEqual(requests.map((request) => request.messages[0].content), [
      "Explain tides.",
      "Explain tides.",
      "Explain tides.",
    ]);
    assert.deepEqual(requests.map((request) => request.model), MODEL_LIST.map(({ id }) => id));
    assert.deepEqual(data.results.map(({ ok }) => ok), [true, true, true]);
  });
});

test("reports a model failure without discarding successful responses", async () => {
  const fetchImpl = async (_url, options) => {
    const { model } = JSON.parse(options.body);
    if (model === MODEL_LIST[1].id) {
      return new Response(JSON.stringify({ error: { message: "Model unavailable." } }), {
        status: 503,
      });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: "A response." } }],
    }), { status: 200 });
  };

  await withServer({ apiKey: "test-key", fetchImpl }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "Hello" }),
    });
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(data.results.map(({ ok }) => ok), [true, false, true]);
    assert.equal(data.results[1].error, "Model unavailable.");
  });
});

test("validates prompt and API key before making upstream requests", async () => {
  let callCount = 0;
  const fetchImpl = async () => {
    callCount += 1;
    throw new Error("Unexpected upstream request");
  };

  await withServer({ apiKey: "", fetchImpl }, async (baseUrl) => {
    const missingKeyResponse = await fetch(`${baseUrl}/api/compare`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "Hello" }),
    });
    assert.equal(missingKeyResponse.status, 503);

    await withServer({ apiKey: "test-key", fetchImpl }, async (keyedBaseUrl) => {
      const invalidPromptResponse = await fetch(`${keyedBaseUrl}/api/compare`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: "  " }),
      });
      assert.equal(invalidPromptResponse.status, 400);
    });
  });
  assert.equal(callCount, 0);
});

test("serves the comparison page and its browser assets", async () => {
  await withServer({ apiKey: "test-key" }, async (baseUrl) => {
    const [page, script, styles] = await Promise.all([
      fetch(baseUrl),
      fetch(`${baseUrl}/app.js`),
      fetch(`${baseUrl}/styles.css`),
    ]);

    assert.equal(page.status, 200);
    assert.match(await page.text(), /Compare model responses/);
    assert.equal(script.status, 200);
    assert.match(await script.text(), /\/api\/compare/);
    assert.equal(styles.status, 200);
    assert.match(await styles.text(), /\.results-grid/);
  });
});
