# LaTeX Visual Editor

## Overview

Build a clean web application that turns an existing LaTeX document into an intuitive visual editing experience.

The core workflow is:

**Upload LaTeX → Edit Visually → Preview PDF → Download PDF**

The user should almost never need to see or understand LaTeX.

LaTeX is simply the underlying document engine used to preserve formatting and generate a professional PDF.

---

## Product Goal

The purpose of the application is to remove the need to manually edit `.tex` files for normal document changes.

A user should be able to upload an existing LaTeX document and then edit its content through a simple interface similar to a lightweight document editor.

The application should be especially useful for documents such as:

- Resumes
- CVs
- Cover letters
- Reports
- Simple academic documents
- Other structured LaTeX documents

The main product principle is:

> Keep LaTeX in the background. Let the user edit the document, not the code.

---

## Main User Flow

### 1. Upload

The user uploads a `.tex` file.

The landing page should contain a simple drag-and-drop upload area.

Example:

```text
---------------------------------------

        Upload your LaTeX document

     Drag and drop your .tex file

                or

           [ Choose File ]

---------------------------------------
```

After upload, the application sends the LaTeX file to the Node.js backend.

The backend parses the document and returns the editable content structure.

---

## 2. Visual Editing Interface

The main editor should be simple, clean, and intuitive.

The user should **not** see LaTeX syntax by default.

The main desktop interface should look approximately like:

```text
----------------------------------------------------------------
|                                                              |
| Document Name                              [ Download PDF ]   |
|                                                              |
----------------------------------------------------------------
|                                |                             |
|                                |                             |
|       VISUAL EDITOR            |        PDF PREVIEW          |
|                                |                             |
|  Experience                    |                             |
|                                |                             |
|  Software Engineer             |                             |
|  Company Name                  |                             |
|                                |                             |
|  • Built internal tools...     |                             |
|  • Improved performance...     |                             |
|  • Worked with...              |                             |
|                                |                             |
|                                |                             |
----------------------------------------------------------------
```

The left side is the editing interface.

The right side is the live or refreshable PDF preview.

---

## Editing Experience

The editor should feel closer to:

- Notion
- Google Docs
- A modern resume builder

It should **not** feel like:

- Overleaf
- VS Code
- A code editor
- A LaTeX IDE

The user should be editing the content itself.

---

## Editable Content

The first version should support editing common LaTeX content such as:

### Section Titles

LaTeX:

```latex
\section{Experience}
```

Visual editor:

```text
Experience
```

The user clicks `Experience` and edits the text directly.

---

### Subsection Titles

LaTeX:

```latex
\subsection{Software Engineer}
```

Visual editor:

```text
Software Engineer
```

---

### Bullet Points

LaTeX:

```latex
\begin{itemize}
    \item Developed internal tools using React.
    \item Improved application performance.
\end{itemize}
```

Visual editor:

```text
• Developed internal tools using React.
• Improved application performance.
```

The user should be able to:

- Click a bullet to edit it
- Add a new bullet
- Delete a bullet
- Reorder bullets

---

### Paragraphs

Normal paragraphs should appear as editable text blocks.

The user clicks the paragraph and edits it directly.

---

## Editing Controls

Keep controls minimal.

For a bullet point, useful controls could appear only when the user hovers over or selects it.

Example:

```text
⋮⋮   Developed internal analytics tools using React.      ×
```

Where:

- `⋮⋮` = drag to reorder
- Text = click to edit
- `×` = delete

An **Add bullet** button can appear underneath a list.

Example:

```text
• Developed internal tools
• Improved application performance

+ Add bullet
```

---

## PDF Preview

The right side of the application displays the compiled PDF.

The preview should visually represent exactly what the downloaded document will look like.

When the user edits the document:

```text
Visual Editor
     ↓
Update underlying LaTeX
     ↓
Send to Node.js backend
     ↓
Compile PDF
     ↓
Refresh PDF Preview
```

The preview does not need to compile after every keystroke.

Use a debounce such as 500–1000 ms, or refresh the PDF after the user finishes editing a field.

There can also be a small **Refresh Preview** button if necessary.

---

## Download PDF

The top-right area should contain a prominent:

**Download PDF**

button.

When clicked:

1. Send the current document state to the backend.
2. Generate the latest LaTeX source.
3. Compile the LaTeX document.
4. Return the generated PDF.
5. Download the PDF to the user's device.

The user should never need to manually compile anything.

---

# Technical Architecture

## Frontend

Recommended stack:

- React
- Next.js
- TypeScript
- Tailwind CSS

The frontend is responsible for:

- File upload
- Visual editor
- Editable document state
- Adding and deleting content
- Reordering bullets
- PDF preview
- Calling backend APIs
- Downloading the generated PDF

---

## Backend

Use **Node.js**.

Recommended options:

- Node.js
- Express.js

or

- Next.js API routes / Route Handlers

Node.js is responsible for:

- Receiving uploaded `.tex` files
- Reading LaTeX source
- Parsing editable elements
- Creating the document structure used by the frontend
- Applying user edits back to the LaTeX source
- Compiling LaTeX
- Returning generated PDFs
- Handling compilation errors
- Cleaning temporary files

---

# Backend Flow

## Upload

Example endpoint:

```text
POST /api/documents/upload
```

Input:

```text
.tex file
```

Backend:

1. Save the uploaded file into a temporary workspace.
2. Read the LaTeX source.
3. Parse supported elements.
4. Assign IDs to editable blocks.
5. Return the parsed document structure.

Example response:

```json
{
  "documentId": "abc123",
  "fileName": "resume.tex",
  "blocks": [
    {
      "id": "block-1",
      "type": "section",
      "text": "Experience"
    },
    {
      "id": "block-2",
      "type": "bulletList",
      "items": [
        {
          "id": "item-1",
          "text": "Developed internal tools using React."
        },
        {
          "id": "item-2",
          "text": "Improved application performance."
        }
      ]
    }
  ]
}
```

The exact data model can evolve as implementation progresses.

---

# Updating Content

When a user changes something in the visual editor, update the application's structured document state.

For example:

```json
{
  "id": "item-1",
  "text": "Developed internal analytics tools using React and TypeScript."
}
```

The backend should map this change back to the correct location in the original LaTeX source.

---

# Critical LaTeX Requirement

## Preserve the Original LaTeX

Do **not** parse the document and then regenerate an entirely new LaTeX file from scratch.

Instead:

1. Keep the original uploaded LaTeX source.
2. Identify editable ranges or nodes.
3. Associate those areas with stable IDs.
4. Modify only those specific areas when the user edits them.
5. Leave everything else untouched.

This is extremely important.

Uploaded documents may contain:

- Custom resume templates
- Custom commands
- Custom environments
- Packages
- Fonts
- Spacing rules
- Headers
- Footers
- Tables
- Margins
- Layout configuration

The application should preserve these whenever possible.

Unsupported LaTeX should remain untouched.

---

# Parsing Strategy

For the MVP, focus on identifying common editable structures.

Support:

```latex
\section{}
```

```latex
\subsection{}
```

```latex
\subsubsection{}
```

```latex
\begin{itemize}
\item ...
\end{itemize}
```

```latex
\begin{enumerate}
\item ...
\end{enumerate}
```

and normal text paragraphs.

Preserve inline formatting commands such as:

```latex
\textbf{}
```

```latex
\textit{}
```

```latex
\underline{}
```

The editor does not necessarily need to expose formatting controls in the first version, but existing formatting should not be destroyed.

---

# PDF Compilation

The Node.js backend should compile the generated `.tex` file into a PDF.

Recommended compiler:

```bash
latexmk -pdf document.tex
```

or:

```bash
pdflatex document.tex
```

`latexmk` is preferred because it handles repeated compilation more reliably.

Example Node.js flow:

```text
Node.js
   ↓
Create temporary directory
   ↓
Write updated .tex
   ↓
Run latexmk
   ↓
Generate PDF
   ↓
Return PDF
   ↓
Delete temporary files
```

---

# Compilation Security

Uploaded LaTeX must be considered untrusted.

Do not directly allow unrestricted LaTeX execution on the production server.

Compilation should run inside an isolated environment such as a Docker container.

Requirements:

- Disable shell escape
- Limit filesystem access
- Limit CPU execution time
- Limit memory
- Prevent network access where possible
- Prevent access to server environment variables
- Prevent access to server secrets
- Automatically terminate long-running compilation
- Delete temporary files after compilation

Never use:

```text
-shell-escape
```

for uploaded user documents.

---

# Error Handling

If a PDF cannot be compiled, do not show a huge LaTeX log immediately.

Show something simple such as:

```text
We couldn't generate the PDF.

There appears to be an issue with the uploaded LaTeX document.

[ View Details ]
```

`View Details` can reveal the relevant compiler error for debugging.

---

# MVP Scope

The MVP should focus on one thing:

**Make existing LaTeX documents easy to edit without touching LaTeX.**

Required MVP features:

- Upload `.tex`
- Parse document
- Display visual editor
- Edit section titles
- Edit subsection titles
- Edit paragraphs
- Edit bullet points
- Add bullet points
- Delete bullet points
- Reorder bullet points
- Preserve original LaTeX formatting
- Compile PDF
- Preview PDF
- Download PDF

---

# Do Not Prioritize

The MVP does **not** need:

- A full LaTeX source editor
- Syntax highlighting
- A code editing interface
- Complex LaTeX authoring
- Building documents from scratch
- Collaboration
- Comments
- Version history
- User accounts
- Cloud storage
- AI features

These can come later.

The main experience should remain extremely focused.

---

# UX Principles

## 1. Hide Complexity

The user should rarely know that LaTeX is being manipulated.

Instead of:

```latex
\item Improved backend performance by 35\%
```

show:

```text
Improved backend performance by 35%
```

---

## 2. Preserve Formatting

The application's job is primarily to change content while leaving the existing design intact.

---

## 3. Make Editing Obvious

If something can be edited, clicking it should allow the user to edit it.

Avoid requiring configuration menus for simple changes.

---

## 4. Keep the Interface Minimal

The editor should have very few permanent controls.

A good top bar might contain only:

```text
Logo       resume.tex                     Download PDF
```

The rest of the screen should be dedicated to:

```text
Editor | PDF Preview
```

---

## 5. Make PDF the Source of Visual Truth

The visual editor does not need to perfectly recreate every detail of the document's formatting.

Its purpose is to make content editing easy.

The PDF preview shows the user exactly how the final document looks.

This means the application does **not** need to build a complete WYSIWYG LaTeX renderer.

The preferred model is:

```text
Simple Content Editor + Accurate PDF Preview
```

rather than:

```text
Full Microsoft Word-style renderer
```

This significantly reduces complexity while still providing the intended user experience.

---

# Example Resume Workflow

The user uploads:

```text
Christopher-Mezzacappa-Resume.tex
```

The application opens:

```text
---------------------------------------------------------------

Christopher-Mezzacappa-Resume.tex                 Download PDF

---------------------------------------------------------------
|                              |                                |
| EXPERIENCE                   |                                |
|                              |                                |
| Software Engineer            |                                |
| Genetec                      |                                |
|                              |          PDF PAGE              |
| • Developed internal...      |                                |
| • Built scalable...          |                                |
| • Improved...                |                                |
|                              |                                |
| + Add bullet                 |                                |
|                              |                                |
---------------------------------------------------------------
```

The user changes:

```text
Developed internal dashboard using React.
```

to:

```text
Developed an internal analytics dashboard using React and TypeScript.
```

The application updates the corresponding LaTeX.

The PDF preview refreshes.

The user clicks:

```text
Download PDF
```

and receives the updated resume.

---

# Suggested Project Structure

```text
latex-editor/
│
├── frontend/
│   ├── components/
│   │   ├── Editor.tsx
│   │   ├── EditableText.tsx
│   │   ├── BulletList.tsx
│   │   ├── BulletItem.tsx
│   │   ├── PDFPreview.tsx
│   │   └── UploadArea.tsx
│   │
│   ├── pages/
│   └── services/
│
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── services/
│   │   │   ├── latexParser.js
│   │   │   ├── latexUpdater.js
│   │   │   └── pdfCompiler.js
│   │   └── utils/
│   │
│   └── server.js
│
├── docker/
│   └── latex/
│       └── Dockerfile
│
└── README.md
```

---

# Future Features

After the core workflow works well, possible additions include:

- ZIP project uploads
- Multi-file LaTeX projects
- Images
- Bibliographies
- Resume-specific editing mode
- Rich text controls
- Custom templates
- User accounts
- Saved documents
- Autosave
- Version history
- Shareable links
- AI bullet rewriting
- AI grammar improvements
- AI resume optimization

---

# Final Product Principle

The user should think:

> "I'm editing my resume."

Not:

> "I'm editing a LaTeX document."

LaTeX should remain the invisible formatting and PDF-generation layer underneath the application.

The primary interface is:

**Intuitive Visual Editor + Accurate PDF Preview + Download PDF**
