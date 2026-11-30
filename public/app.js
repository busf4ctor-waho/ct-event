const form = document.querySelector("#prompt-form");
const promptInput = document.querySelector("#prompt");
const charCount = document.querySelector("#char-count");
const submitButton = document.querySelector("#submit-button");
const resultsSection = document.querySelector("#results-section");
const resultsGrid = document.querySelector("#results");
const resultsStatus = document.querySelector("#results-status");
const errorMessage = document.querySelector("#error-message");

promptInput.addEventListener("input", () => {
  charCount.textContent = `${promptInput.value.length} / 4000`;
});

function createResultCard(result) {
  const article = document.createElement("article");
  article.className = "result-card";

  const header = document.createElement("div");
  header.className = "result-card-header";
  const title = document.createElement("h3");
  title.textContent = result.name;
  const badge = document.createElement("span");
  badge.className = `result-badge${result.ok === false ? " error" : ""}`;
  badge.textContent = result.ok === false ? "Error" : result.pending ? "Running" : "Complete";
  header.append(title, badge);

  const content = document.createElement("p");
  content.className = `result-content${result.pending ? " pending" : ""}`;
  content.textContent = result.pending
    ? "Waiting for model response…"
    : result.ok === false
      ? result.error
      : result.content;
  article.append(header, content);
  return article;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const prompt = promptInput.value.trim();
  if (!prompt) return;

  submitButton.disabled = true;
  submitButton.setAttribute("aria-busy", "true");
  errorMessage.hidden = true;
  resultsSection.hidden = false;
  resultsStatus.textContent = "Running three requests in parallel…";
  resultsGrid.replaceChildren(
    ...["GPT-4.1 Mini", "Claude Sonnet 4", "Gemini 2.5 Flash"].map((name) =>
      createResultCard({ name, pending: true }),
    ),
  );

  try {
    const response = await fetch("/api/compare", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to compare model responses.");

    resultsGrid.replaceChildren(...data.results.map(createResultCard));
    const failed = data.results.filter((result) => !result.ok).length;
    resultsStatus.textContent = failed
      ? `${data.results.length - failed} of ${data.results.length} responses received`
      : "All responses received";
  } catch (error) {
    resultsStatus.textContent = "";
    errorMessage.textContent = error.message || "Something went wrong. Please try again.";
    errorMessage.hidden = false;
    resultsSection.hidden = true;
  } finally {
    submitButton.disabled = false;
    submitButton.removeAttribute("aria-busy");
  }
});
