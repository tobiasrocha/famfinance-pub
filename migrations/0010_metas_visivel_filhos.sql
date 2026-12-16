-- FFN-B-049 / FFN-RF-023 — metas visíveis aos filhos (etapa "expand"; padrão: não visível).
ALTER TABLE metas ADD COLUMN visivel_filhos INTEGER NOT NULL DEFAULT 0 CHECK (visivel_filhos IN (0, 1));
