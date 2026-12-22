# Meterline Customer Conversations

> Real customer discovery interviews conducted for Meterline.

## Discovery Goals
- Understand how builders currently estimate, track, and explain monthly LLM API spend.
- Identify which optimization levers (prompt caching, batch APIs, model routing, tier downgrades) feel most actionable vs. hardest to estimate.
- Validate whether plain-English workload intake saves time over spreadsheets.

---

## Interview 1 — Unmesh Joshi

- **Role / Context:** B.Tech CSE Student
- **Date:** 2026-12-22
- **API & Project:** Gemini API — Used while experimenting with an AI chatbot for a college project.
- **Key Insights:**
  - Has mostly used Gemini API because it is easy to integrate and useful for testing AI-based applications.
  - Usually checks API usage through Google AI Studio but does not maintain a proper monthly expense record.
  - Finds cheaper model recommendations useful, especially when they don't significantly affect response quality.
- **Exact Quote:**
  > "I don't really track every API request. I mostly check the usage when I'm working on a project, but knowing how to reduce the cost would definitely help."

---

## Interview 2 — Aardhaya Khandelwal

- **Role / Context:** B.Tech CSE Student
- **Date:** 2026-12-22
- **API & Project:** OpenAI API — Used for experimenting with text generation and AI-based features in a mini-project.
- **Key Insights:**
  - Has used OpenAI API to generate responses and test different prompts.
  - Checks usage occasionally through the API dashboard rather than tracking expenses daily.
  - Would find a cost calculator that estimates expenses before running an application particularly useful.
- **Exact Quote:**
  > "Sometimes we focus so much on making the AI feature work that we forget how much it might cost when more users start using it."

---

## Interview 3 — Shruti Raj

- **Role / Context:** B.Tech CSE Student
- **Date:** 2026-12-22
- **API & Project:** Gemini API — Used for experimenting with AI-powered features in academic projects.
- **Key Insights:**
  - Uses Gemini mainly for testing prompts and integrating AI-generated responses.
  - Doesn't have a fixed method for tracking API usage or monthly expenses.
  - Would prefer a tool that explains cheaper model alternatives and potential savings from caching and batching in simple English.
- **Exact Quote:**
  > "I would prefer something where I can just explain my project and get an idea of which model is affordable and how much I can save."

---

## Cross-Interview Synthesis

- **Ad-hoc tracking creates a clear need for plain-English intake & pre-launch forecasting:** None of the three builders maintain structured monthly expense logs (relying only on occasional checks in Google AI Studio or the OpenAI dashboard), and both Aardhaya and Shruti want effortless upfront estimation before scaling. This directly validates Meterline's **plain-English AI intake** (`POST /api/intake`), which converts a quick project description into structured token rows without requiring spreadsheet setup.
- **Actionable savings levers resonate when explained clearly:** All three interviewees want practical guidance on reducing spend without sacrificing output quality—specifically cheaper model alternatives and understandable savings from caching and batching. This reinforces Meterline's **non-overlapping caching/batching breakdown** (with live 0–100% sliders and visual waterfall charts) and **same-provider tier downgrade recommendations** (`flagship → mid → small`) across all 6 providers.
