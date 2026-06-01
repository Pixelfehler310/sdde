# SDDE Spec Format Reference

Use this reference when drafting or repairing documentation pages in `docs/`.

## Root Shape

```json
{
  "title": "Page Title",
  "description": "Short summary",
  "order": 1,
  "content": []
}
```

## Allowed Block Types

### Heading

```json
{
  "type": "heading",
  "level": 2,
  "text": "Heading text"
}
```

### Paragraph

```json
{
  "type": "paragraph",
  "text": "Paragraph text with **bold** or `inline code`."
}
```

### Bullet List

```json
{
  "type": "bullet-list",
  "items": ["First item", "Second item"]
}
```

### Table

```json
{
  "type": "table",
  "headers": ["Column A", "Column B"],
  "rows": [["Value A1", "Value B1"]]
}
```

### Diagram

```json
{
  "type": "diagram",
  "format": "mermaid",
  "code": "graph TD\n  A[Start] --> B[Finish]"
}
```

## Link Rules

- Use Markdown links inside text values.
- Resolve paths from the `docs/` root.
- Example: `[Architecture](01-architecture/vtt-engine.json)`
- Skip external links only when they start with `http://` or `https://`.

## Authoring Constraints

- Keep content blocks flat and explicit.
- Avoid custom keys unless the renderer and validator already support them.
- Prefer small, focused pages over large mixed-topic files.