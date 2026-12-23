const Exporter = (function() {

    function getVisibleTables(tables, selectedTableNames) {
        if (!selectedTableNames || selectedTableNames.length === 0) {
            return tables.filter(t => t.visible !== false);
        }
        return tables.filter(t => selectedTableNames.includes(t.name) && t.visible !== false);
    }

    function getRelatedRelations(relations, visibleTables) {
        const visibleNames = new Set(visibleTables.map(t => t.name));
        return relations.filter(r => visibleNames.has(r.fromTable) && visibleNames.has(r.toTable));
    }

    function calculateBounds(tables, positions) {
        const { TABLE_WIDTH, calculateTableHeight } = LayoutEngine;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        tables.forEach(t => {
            const pos = positions[t.name] || { x: 0, y: 0 };
            const h = calculateTableHeight(t.columns);
            minX = Math.min(minX, pos.x);
            minY = Math.min(minY, pos.y);
            maxX = Math.max(maxX, pos.x + TABLE_WIDTH);
            maxY = Math.max(maxY, pos.y + h);
        });

        return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }

    function generateSVG(tables, relations, positions, options) {
        options = options || {};
        const padding = options.padding || 32;
        const bgType = options.background || 'theme';
        const { TABLE_WIDTH, TABLE_HEADER_HEIGHT, TABLE_ROW_HEIGHT, calculateTableHeight, calculateConnectionPoints, generateBezierPath } = LayoutEngine;

        const visibleTables = getVisibleTables(tables, options.selectedTables);
        const visibleRelations = getRelatedRelations(relations, visibleTables);

        const styles = getComputedStyle(document.documentElement);
        const tableCardBg = styles.getPropertyValue('--table-card-bg').trim() || '#FFFFFF';
        const tableHeaderBg = styles.getPropertyValue('--table-header-bg').trim() || '#007AFF';
        const tableHeaderText = styles.getPropertyValue('--table-header-text').trim() || '#FFFFFF';
        const fieldTextColor = styles.getPropertyValue('--text-primary').trim() || '#1D1D1F';
        const fieldTypeColor = styles.getPropertyValue('--text-secondary').trim() || '#86868B';
        const pkColor = styles.getPropertyValue('--pk-color').trim() || '#FF9500';
        const fkColor = styles.getPropertyValue('--fk-color').trim() || '#007AFF';
        const relationLine = styles.getPropertyValue('--relation-line').trim() || '#C7C7CC';
        const bgColor = styles.getPropertyValue('--bg-primary').trim() || '#F5F5F7';
        const borderColor = styles.getPropertyValue('--border-light').trim() || '#E5E5EA';

        let bgColorValue = 'transparent';
        if (bgType === 'white') {
            bgColorValue = '#FFFFFF';
        } else if (bgType === 'theme') {
            bgColorValue = bgColor;
        }

        const bounds = calculateBounds(visibleTables, positions);
        const svgWidth = bounds.width + padding * 2;
        const svgHeight = bounds.height + padding * 2;
        const offsetX = -bounds.minX + padding;
        const offsetY = -bounds.minY + padding;

        let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">
  <defs>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="rgba(0,0,0,0.08)"/>
    </filter>
    <style>
      .table-card { filter: url(#shadow); }
      .table-header { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif; font-size: 13px; font-weight: 600; }
      .field-text { font-family: "SF Mono", Menlo, Monaco, Consolas, monospace; font-size: 11px; }
    </style>
  </defs>
  ${bgColorValue !== 'transparent' ? `<rect width="${svgWidth}" height="${svgHeight}" fill="${bgColorValue}"/>` : ''}
  <g transform="translate(${offsetX}, ${offsetY})">
`;

        visibleRelations.forEach(r => {
            const fromTable = visibleTables.find(t => t.name === r.fromTable);
            const toTable = visibleTables.find(t => t.name === r.toTable);
            if (!fromTable || !toTable) return;

            const pos1 = positions[r.fromTable] || { x: 0, y: 0 };
            const pos2 = positions[r.toTable] || { x: 0, y: 0 };

            const { startX, startY, endX, endY } = calculateConnectionPoints(
                fromTable, pos1, toTable, pos2, r.fromColumn, r.toColumn
            );

            const path = generateBezierPath(startX, startY, endX, endY);
            svg += `    <path d="${path}" stroke="${relationLine}" stroke-width="2" fill="none"/>\n`;

            const angle = Math.atan2(endY - startY, endX - startX);
            const arrowSize = 8;
            const arrow1X = endX - arrowSize * Math.cos(angle - Math.PI / 6);
            const arrow1Y = endY - arrowSize * Math.sin(angle - Math.PI / 6);
            const arrow2X = endX - arrowSize * Math.cos(angle + Math.PI / 6);
            const arrow2Y = endY - arrowSize * Math.sin(angle + Math.PI / 6);
            svg += `    <polygon points="${endX},${endY} ${arrow1X},${arrow1Y} ${arrow2X},${arrow2Y}" fill="${relationLine}"/>\n`;
        });

        visibleTables.forEach(t => {
            const pos = positions[t.name] || { x: 0, y: 0 };
            const h = calculateTableHeight(t.columns);

            svg += `    <g class="table-card" transform="translate(${pos.x}, ${pos.y})">\n`;
            svg += `      <rect width="${TABLE_WIDTH}" height="${h}" rx="12" ry="12" fill="${tableCardBg}" stroke="${borderColor}" stroke-width="1"/>\n`;
            svg += `      <rect width="${TABLE_WIDTH}" height="${TABLE_HEADER_HEIGHT}" rx="12" ry="12" fill="${tableHeaderBg}"/>\n`;
            svg += `      <rect y="${TABLE_HEADER_HEIGHT - 12}" width="${TABLE_WIDTH}" height="12" fill="${tableHeaderBg}"/>\n`;
            svg += `      <text x="14" y="25" class="table-header" fill="${tableHeaderText}">${escapeXml(t.name)}</text>\n`;

            t.columns.forEach((col, i) => {
                const y = TABLE_HEADER_HEIGHT + 8 + i * TABLE_ROW_HEIGHT + 16;
                let iconColor = 'transparent';
                let iconContent = '';
                if (col.isPrimaryKey) {
                    iconColor = pkColor;
                    iconContent = '🔑';
                } else if (col.isForeignKey) {
                    iconColor = fkColor;
                    iconContent = '🔗';
                }

                if (iconContent) {
                    svg += `      <text x="14" y="${y}" class="field-text" fill="${iconColor}" font-size="10">${iconContent}</text>\n`;
                }

                const fieldNameColor = col.isPrimaryKey ? pkColor : (col.isForeignKey ? fkColor : fieldTextColor);
                const fieldNameWeight = col.isPrimaryKey ? 'font-weight="600"' : '';
                svg += `      <text x="36" y="${y}" class="field-text" fill="${fieldNameColor}" ${fieldNameWeight}>${escapeXml(col.name)}</text>\n`;

                const typeWidth = estimateTextWidth(col.rawType || col.type, 11);
                svg += `      <text x="${TABLE_WIDTH - 14 - typeWidth}" y="${y}" class="field-text" fill="${fieldTypeColor}">${escapeXml(col.rawType || col.type)}</text>\n`;

                if (!col.isNullable && !col.isPrimaryKey) {
                    svg += `      <text x="${TABLE_WIDTH - 14 - typeWidth - 12}" y="${y}" class="field-text" fill="#FF3B30" font-weight="bold">*</text>\n`;
                }
            });

            svg += `    </g>\n`;
        });

        svg += `  </g>\n</svg>`;
        return svg;
    }

    function estimateTextWidth(text, fontSize) {
        return Math.min(text.length * fontSize * 0.65, 120);
    }

    function escapeXml(text) {
        if (!text) return '';
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    function downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 100);
    }

    async function exportPNG(tables, relations, positions, options) {
        options = options || {};
        const scale = options.scale || 2;
        const svgString = generateSVG(tables, relations, positions, {
            ...options,
            padding: 32
        });

        const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);

        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const parser = new DOMParser();
                const svgDoc = parser.parseFromString(svgString, 'image/svg+xml');
                const svgEl = svgDoc.querySelector('svg');
                const width = parseFloat(svgEl.getAttribute('width'));
                const height = parseFloat(svgEl.getAttribute('height'));

                const canvas = document.createElement('canvas');
                canvas.width = width * scale;
                canvas.height = height * scale;
                const ctx = canvas.getContext('2d');
                ctx.scale(scale, scale);
                ctx.drawImage(img, 0, 0);

                canvas.toBlob(blob => {
                    URL.revokeObjectURL(url);
                    if (blob) {
                        const downloadUrl = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = downloadUrl;
                        a.download = options.filename || 'er-diagram.png';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        setTimeout(() => URL.revokeObjectURL(downloadUrl), 100);
                        resolve();
                    } else {
                        reject(new Error('Canvas to Blob failed'));
                    }
                }, 'image/png');
            };
            img.onerror = (e) => {
                URL.revokeObjectURL(url);
                reject(e);
            };
            img.src = url;
        });
    }

    function exportSVG(tables, relations, positions, options) {
        options = options || {};
        const svgString = generateSVG(tables, relations, positions, {
            ...options,
            padding: 32
        });
        downloadFile(svgString, options.filename || 'er-diagram.svg', 'image/svg+xml');
    }

    async function copyToClipboard(tables, relations, positions, options) {
        options = options || {};
        const scale = 2;
        const svgString = generateSVG(tables, relations, positions, {
            ...options,
            padding: 32,
            background: 'white'
        });

        const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);

        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = async () => {
                const parser = new DOMParser();
                const svgDoc = parser.parseFromString(svgString, 'image/svg+xml');
                const svgEl = svgDoc.querySelector('svg');
                const width = parseFloat(svgEl.getAttribute('width'));
                const height = parseFloat(svgEl.getAttribute('height'));

                const canvas = document.createElement('canvas');
                canvas.width = width * scale;
                canvas.height = height * scale;
                const ctx = canvas.getContext('2d');
                ctx.scale(scale, scale);
                ctx.drawImage(img, 0, 0);

                try {
                    canvas.toBlob(async (blob) => {
                        URL.revokeObjectURL(url);
                        if (blob) {
                            try {
                                await navigator.clipboard.write([
                                    new ClipboardItem({ 'image/png': blob })
                                ]);
                                resolve();
                            } catch (e) {
                                const downloadUrl = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = downloadUrl;
                                a.download = 'er-diagram.png';
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                setTimeout(() => URL.revokeObjectURL(downloadUrl), 100);
                                resolve();
                            }
                        } else {
                            reject(new Error('Canvas to Blob failed'));
                        }
                    }, 'image/png');
                } catch (e) {
                    URL.revokeObjectURL(url);
                    reject(e);
                }
            };
            img.onerror = (e) => {
                URL.revokeObjectURL(url);
                reject(e);
            };
            img.src = url;
        });
    }

    function getRelatedTables(tableName, tables, relations) {
        const related = new Set([tableName]);
        let changed = true;
        while (changed) {
            changed = false;
            relations.forEach(r => {
                if (related.has(r.fromTable) && !related.has(r.toTable)) {
                    related.add(r.toTable);
                    changed = true;
                }
                if (related.has(r.toTable) && !related.has(r.fromTable)) {
                    related.add(r.fromTable);
                    changed = true;
                }
            });
        }
        return Array.from(related);
    }

    return {
        generateSVG,
        exportPNG,
        exportSVG,
        copyToClipboard,
        getRelatedTables,
        getVisibleTables,
        getRelatedRelations
    };
})();
