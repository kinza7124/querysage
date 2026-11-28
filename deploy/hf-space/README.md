---
title: QuerySage
emoji: 🌿
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
license: apache-2.0
short_description: Fine-tuned Qwen3-0.6B that debugs MySQL queries
---

# QuerySage demo

A fine-tuned **Qwen3-0.6B** that reads a MySQL query and its error, explains the bug, writes the smallest fix,
and verifies it on a real MySQL 8 server (the Sakila sample database).

- Every query runs inside a transaction that is rolled back, and schema changes are never executed.
- This is a **public demo**, so don't paste private schemas or data. To keep everything on your own machine, run QuerySage locally.
- Free CPU hardware: a diagnosis takes a few seconds, and the Space sleeps when nobody uses it.

API: `GET /api/status`, `GET /api/databases`, `GET /api/schema/{db}`, `POST /api/run`, `POST /api/diagnose`.
