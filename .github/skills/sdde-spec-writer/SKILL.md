---
name: sdde-spec-writer
description: 'Create, update, review, and validate SDDE JSON documentation specs in docs/. Use for schema-compliant content blocks, wiki links, ordering, and spec validation.'
argument-hint: 'Describe the spec page or validation task'
user-invocable: true
disable-model-invocation: false
---

# SDDE Spec Writer

Use this skill when working on SDDE documentation pages in `docs/`.

## When to Use

- Create a new JSON spec page in `docs/`
- Update an existing spec page without breaking the rendering schema
- Repair invalid content blocks, broken JSON, or broken wiki links
- Review SDDE docs for schema compliance before finishing changes

## Core Rules

- Write documentation content in English unless the target file already uses another language consistently.
- Edit structured documentation as flat JSON specs only.
- Do not add raw HTML, inline scripts, or custom layout markup.
- Use links relative to the `docs/` root, for example `[Guide](02-sdde-technical-specs/05-how-to-use-guide.json)`.
- Keep block types restricted to the supported schema described in [spec format reference](./references/spec-format.md).

## Procedure

1. Identify the target page and nearest neighboring specs in the same folder.
2. Confirm whether the task is a new page, an update, or a repair.
3. Draft or edit the JSON so the root object includes `title` and `content`, and add `description` or `order` when needed for navigation clarity.
4. Validate each content block against the allowed schema before finishing.
5. Check every internal Markdown link against the `docs/` root.
6. Run the validator with `npx sdde validate`, `npm run docs:validate`, or `npm run validate:specs` depending on the workspace setup.
7. If validation fails, fix the reported file or link and rerun until clean.

## Decision Points

- If you are adding a page to an ordered folder, match the numeric filename convention already used nearby.
- If a section is best expressed visually, use a `diagram` block with Mermaid instead of embedding pseudo-layout text.
- If tabular data is irregular or sparse, prefer `bullet-list` or `paragraph` blocks over forcing a table.
- If a link target does not exist yet, create the target page first or remove the link until the target is present.

## Completion Checks

- JSON parses without errors.
- Every page has a string `title` and an array `content`.
- Every block uses a supported `type` and required fields.
- All internal links resolve to files under `docs/`.
- Validation passes with zero reported errors.

## Resources

- [Spec format reference](./references/spec-format.md)
- [Validator script](./scripts/validate-specs.js)