const LayoutEngine = (function() {

    const TABLE_WIDTH = 240;
    const TABLE_ROW_HEIGHT = 32;
    const TABLE_HEADER_HEIGHT = 40;
    const TABLE_MIN_HEIGHT = TABLE_HEADER_HEIGHT + 32;
    const MARGIN_X = 120;
    const MARGIN_Y = 100;

    function calculateTableHeight(columns) {
        return TABLE_HEADER_HEIGHT + columns.length * TABLE_ROW_HEIGHT + 8;
    }

    function gridLayout(tables) {
        const positions = {};
        const cols = Math.ceil(Math.sqrt(tables.length));
        const spacingX = TABLE_WIDTH + MARGIN_X;
        const spacingY = 250;

        const startX = 100;
        const startY = 100;

        tables.forEach((table, index) => {
            const col = index % cols;
            const row = Math.floor(index / cols);
            positions[table.name] = {
                x: startX + col * spacingX,
                y: startY + row * spacingY
            };
        });

        return positions;
    }

    function forceLayout(tables, relations, onProgress, onComplete, existingPositions) {
        const nodes = tables.map(t => {
            const existingPos = existingPositions && existingPositions[t.name];
            return {
                id: t.name,
                table: t,
                width: TABLE_WIDTH,
                height: calculateTableHeight(t.columns),
                x: existingPos ? existingPos.x + TABLE_WIDTH / 2 : Math.random() * 600 + 200,
                y: existingPos ? existingPos.y + calculateTableHeight(t.columns) / 2 : Math.random() * 400 + 200
            };
        });

        const links = relations
            .filter(r => tables.some(t => t.name === r.fromTable) && tables.some(t => t.name === r.toTable))
            .map(r => ({
                source: r.fromTable,
                target: r.toTable,
                relation: r
            }));

        const simulation = d3.forceSimulation(nodes)
            .force('link', d3.forceLink(links).id(d => d.id).distance(200).strength(0.3))
            .force('charge', d3.forceManyBody().strength(-800))
            .force('center', d3.forceCenter(500, 350))
            .force('collision', d3.forceCollide().radius(d => Math.max(d.width, d.height) / 2 + 60))
            .force('x', d3.forceX(500).strength(0.05))
            .force('y', d3.forceY(350).strength(0.05))
            .alphaDecay(0.05)
            .velocityDecay(0.4);

        let iterations = 0;
        const maxIterations = 300;

        simulation.on('tick', () => {
            iterations++;
            if (onProgress) {
                const positions = {};
                nodes.forEach(n => {
                    positions[n.id] = { x: n.x - n.width / 2, y: n.y - n.height / 2 };
                });
                onProgress(positions);
            }
        });

        simulation.on('end', () => {
            const positions = {};
            let minX = Infinity, minY = Infinity;
            nodes.forEach(n => {
                minX = Math.min(minX, n.x - n.width / 2);
                minY = Math.min(minY, n.y - n.height / 2);
            });

            const offsetX = 80 - minX;
            const offsetY = 80 - minY;

            nodes.forEach(n => {
                positions[n.id] = {
                    x: Math.max(80, n.x - n.width / 2 + offsetX),
                    y: Math.max(80, n.y - n.height / 2 + offsetY)
                };
            });

            if (onComplete) {
                onComplete(positions);
            }
        });

        setTimeout(() => {
            if (simulation.alpha() > 0.01) {
                simulation.stop();
                const positions = {};
                let minX = Infinity, minY = Infinity;
                nodes.forEach(n => {
                    minX = Math.min(minX, n.x - n.width / 2);
                    minY = Math.min(minY, n.y - n.height / 2);
                });
                const offsetX = 80 - minX;
                const offsetY = 80 - minY;
                nodes.forEach(n => {
                    positions[n.id] = {
                        x: Math.max(80, n.x - n.width / 2 + offsetX),
                        y: Math.max(80, n.y - n.height / 2 + offsetY)
                    };
                });
                if (onComplete) onComplete(positions);
            }
        }, 3000);

        return simulation;
    }

    function layeredLayout(tables, relations) {
        const positions = {};
        const tableMap = {};
        tables.forEach(t => { tableMap[t.name] = t; });

        const inDegree = {};
        const adjList = {};
        tables.forEach(t => {
            inDegree[t.name] = 0;
            adjList[t.name] = [];
        });

        relations.forEach(r => {
            if (tableMap[r.fromTable] && tableMap[r.toTable] && r.fromTable !== r.toTable) {
                if (!adjList[r.toTable]) adjList[r.toTable] = [];
                adjList[r.toTable].push(r.fromTable);
                inDegree[r.fromTable] = (inDegree[r.fromTable] || 0) + 1;
            }
        });

        const layers = [];
        const visited = new Set();
        let queue = tables.filter(t => (inDegree[t.name] || 0) === 0).map(t => t.name);

        while (queue.length > 0) {
            const layer = [];
            const nextQueue = [];
            queue.forEach(name => {
                if (!visited.has(name)) {
                    visited.add(name);
                    layer.push(name);
                    (adjList[name] || []).forEach(child => {
                        inDegree[child]--;
                        if (inDegree[child] === 0) {
                            nextQueue.push(child);
                        }
                    });
                }
            });
            if (layer.length > 0) layers.push(layer);
            queue = nextQueue;
        }

        tables.forEach(t => {
            if (!visited.has(t.name)) {
                let added = false;
                for (let i = 0; i < layers.length; i++) {
                    if (layers[i].length < 5) {
                        layers[i].push(t.name);
                        added = true;
                        break;
                    }
                }
                if (!added) {
                    layers.push([t.name]);
                }
            }
        });

        const startX = 100;
        const startY = 100;
        const layerSpacingY = 280;
        const tableSpacingX = TABLE_WIDTH + MARGIN_X;

        layers.forEach((layer, layerIndex) => {
            const layerWidth = layer.length * tableSpacingX - MARGIN_X;
            const startOffsetX = Math.max(0, (layers.length * tableSpacingX - layerWidth) / 2);
            layer.forEach((tableName, colIndex) => {
                positions[tableName] = {
                    x: startX + startOffsetX + colIndex * tableSpacingX,
                    y: startY + layerIndex * layerSpacingY
                };
            });
        });

        return positions;
    }

    function calculateConnectionPoints(table1, pos1, table2, pos2, col1Name, col2Name) {
        const h1 = calculateTableHeight(table1.columns);
        const h2 = calculateTableHeight(table2.columns);

        const col1Index = table1.columns.findIndex(c => c.name === col1Name);
        const col2Index = table2.columns.findIndex(c => c.name === col2Name);

        const rowY1 = TABLE_HEADER_HEIGHT + 4 + (col1Index >= 0 ? col1Index : 0) * TABLE_ROW_HEIGHT + TABLE_ROW_HEIGHT / 2;
        const rowY2 = TABLE_HEADER_HEIGHT + 4 + (col2Index >= 0 ? col2Index : 0) * TABLE_ROW_HEIGHT + TABLE_ROW_HEIGHT / 2;

        const x1 = pos1.x;
        const y1 = pos1.y + rowY1;
        const x2 = pos2.x;
        const y2 = pos2.y + rowY2;

        const cx1 = pos1.x + TABLE_WIDTH / 2;
        const cy1 = pos1.y + h1 / 2;
        const cx2 = pos2.x + TABLE_WIDTH / 2;
        const cy2 = pos2.y + h2 / 2;

        let startX, startY, endX, endY;

        if (cx2 > cx1 + TABLE_WIDTH / 2 + 20) {
            startX = pos1.x + TABLE_WIDTH;
            startY = y1;
            endX = pos2.x;
            endY = y2;
        } else if (cx1 > cx2 + TABLE_WIDTH / 2 + 20) {
            startX = pos1.x;
            startY = y1;
            endX = pos2.x + TABLE_WIDTH;
            endY = y2;
        } else {
            if (cy2 > cy1) {
                startX = pos1.x + TABLE_WIDTH / 2;
                startY = pos1.y + h1;
                endX = pos2.x + TABLE_WIDTH / 2;
                endY = pos2.y;
            } else {
                startX = pos1.x + TABLE_WIDTH / 2;
                startY = pos1.y;
                endX = pos2.x + TABLE_WIDTH / 2;
                endY = pos2.y + h2;
            }
        }

        return { startX, startY, endX, endY };
    }

    function generateBezierPath(startX, startY, endX, endY) {
        const dx = Math.abs(endX - startX);
        const dy = Math.abs(endY - startY);
        const controlOffset = Math.min(dx * 0.5, 120);

        const isHorizontal = dx > dy;

        let cp1x, cp1y, cp2x, cp2y;

        if (isHorizontal) {
            cp1x = startX + (endX > startX ? controlOffset : -controlOffset);
            cp1y = startY;
            cp2x = endX + (endX > startX ? -controlOffset : controlOffset);
            cp2y = endY;
        } else {
            cp1x = startX;
            cp1y = startY + (endY > startY ? controlOffset : -controlOffset);
            cp2x = endX;
            cp2y = endY + (endY > startY ? -controlOffset : controlOffset);
        }

        return `M ${startX} ${startY} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${endX} ${endY}`;
    }

    function fitView(canvasWidth, canvasHeight, tables, positions, padding) {
        padding = padding || 80;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        tables.forEach(t => {
            const pos = positions[t.name] || { x: 0, y: 0 };
            const h = calculateTableHeight(t.columns);
            minX = Math.min(minX, pos.x);
            minY = Math.min(minY, pos.y);
            maxX = Math.max(maxX, pos.x + TABLE_WIDTH);
            maxY = Math.max(maxY, pos.y + h);
        });

        const contentWidth = maxX - minX;
        const contentHeight = maxY - minY;

        const scaleX = (canvasWidth - padding * 2) / contentWidth;
        const scaleY = (canvasHeight - padding * 2) / contentHeight;
        const scale = Math.min(scaleX, scaleY, 1.2);

        const offsetX = (canvasWidth - contentWidth * scale) / 2 - minX * scale;
        const offsetY = (canvasHeight - contentHeight * scale) / 2 - minY * scale;

        return { scale, offsetX, offsetY };
    }

    function networkLayout(tables, relations) {
        const positions = {};
        const NODE_RADIUS = 140;
        const SPACING = 360;

        const cols = Math.ceil(Math.sqrt(tables.length));
        const startX = 200;
        const startY = 200;

        tables.forEach((table, index) => {
            const col = index % cols;
            const row = Math.floor(index / cols);
            positions[table.name] = {
                x: startX + col * SPACING,
                y: startY + row * SPACING,
                radius: NODE_RADIUS
            };
        });

        return positions;
    }

    function calculateNetworkFieldPositions(table, centerPos) {
        const fields = table.columns;
        const count = fields.length;
        const radius = centerPos.radius || 140;
        const positions = [];

        const angleStep = (Math.PI * 2) / Math.max(count, 1);
        const startAngle = -Math.PI / 2;

        fields.forEach((field, i) => {
            const angle = startAngle + i * angleStep;
            positions.push({
                field: field,
                x: centerPos.x + radius * Math.cos(angle),
                y: centerPos.y + radius * Math.sin(angle),
                angle: angle
            });
        });

        return positions;
    }

    function calculateNetworkConnectionPoints(fromTable, fromPos, toTable, toPos, fromColumn, toColumn) {
        const fromFields = calculateNetworkFieldPositions(fromTable, fromPos);
        const toFields = calculateNetworkFieldPositions(toTable, toPos);

        const fromField = fromFields.find(f => f.field.name === fromColumn) || fromFields[0];
        const toField = toFields.find(f => f.field.name === toColumn) || toFields[0];

        if (!fromField || !toField) return null;

        const midX = (fromField.x + toField.x) / 2;
        const midY = (fromField.y + toField.y) / 2;

        return {
            startX: fromField.x,
            startY: fromField.y,
            endX: toField.x,
            endY: toField.y,
            midX,
            midY
        };
    }

    function fitNetworkView(canvasWidth, canvasHeight, tables, positions, padding) {
        padding = padding || 80;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        tables.forEach(t => {
            const pos = positions[t.name] || { x: 0, y: 0, radius: 140 };
            const r = pos.radius || 140;
            minX = Math.min(minX, pos.x - r);
            minY = Math.min(minY, pos.y - r);
            maxX = Math.max(maxX, pos.x + r);
            maxY = Math.max(maxY, pos.y + r);
        });

        const contentWidth = maxX - minX;
        const contentHeight = maxY - minY;

        const scaleX = (canvasWidth - padding * 2) / contentWidth;
        const scaleY = (canvasHeight - padding * 2) / contentHeight;
        const scale = Math.min(scaleX, scaleY, 1.2);

        const offsetX = (canvasWidth - contentWidth * scale) / 2 - minX * scale;
        const offsetY = (canvasHeight - contentHeight * scale) / 2 - minY * scale;

        return { scale, offsetX, offsetY };
    }

    return {
        TABLE_WIDTH,
        TABLE_HEADER_HEIGHT,
        TABLE_ROW_HEIGHT,
        calculateTableHeight,
        gridLayout,
        forceLayout,
        layeredLayout,
        networkLayout,
        calculateNetworkFieldPositions,
        calculateNetworkConnectionPoints,
        calculateConnectionPoints,
        generateBezierPath,
        fitView,
        fitNetworkView
    };
})();
