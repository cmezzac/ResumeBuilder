# Isolated LaTeX compilation environment for production use.
#
# Uploaded LaTeX is untrusted input. In production, run latexmk inside this
# container instead of on the host, one container per compile job:
#
#   docker build -t latex-compiler docker/latex
#   docker run --rm \
#     --network=none \
#     --memory=512m --cpus=1 \
#     --pids-limit=128 \
#     --read-only --tmpfs /tmp \
#     -v "$JOB_DIR":/work \
#     latex-compiler
#
# where $JOB_DIR contains document.tex. The PDF appears in $JOB_DIR/document.pdf.
# The container has no network, no host filesystem access beyond the job dir,
# and no server environment variables or secrets.

FROM texlive/texlive:latest

WORKDIR /work

# Never allow shell escape; kill runaway compiles after 45s.
ENTRYPOINT ["timeout", "45", "latexmk", \
  "-pdf", \
  "-interaction=nonstopmode", \
  "-halt-on-error", \
  "-file-line-error", \
  "-no-shell-escape", \
  "document.tex"]
