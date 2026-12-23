(function() {
    const state = {
        tables: [],
        relations: [],
        positions: {},
        selectedTables: new Set(),
        selectedRelation: null,
        zoom: d3.zoomIdentity.translate(0, 0).scale(1),
        showGrid: true,
        viewMode: 'network',
        currentTheme: 'apple-light',
        currentDialect: 'mysql',
        history: [],
        historyIndex: -1,
        isDragging: false,
        dragTable: null,
        dragOffset: { x: 0, y: 0 },
        isPanning: false,
        panStart: { x: 0, y: 0 },
        isSelecting: false,
        selectionBox: null,
        selectStart: { x: 0, y: 0 },
        contextMenuTable: null
    };

    let editor;

    function init() {
        initEditor();
        initTheme();
        bindEvents();
        loadFromStorage();
        initViewMode();
        updateZoomDisplay();
    }

    function initViewMode() {
        const savedMode = localStorage.getItem('er-view-mode') || 'network';
        state.viewMode = savedMode;
        document.getElementById('btnViewNetwork').classList.toggle('active', savedMode === 'network');
        document.getElementById('btnViewTable').classList.toggle('active', savedMode === 'table');
        const canvasWrapper = document.getElementById('canvasWrapper');
        canvasWrapper.classList.toggle('view-network', savedMode === 'network');
        canvasWrapper.classList.toggle('view-table', savedMode === 'table');
    }

    function initEditor() {
        editor = CodeMirror.fromTextArea(document.getElementById('sqlInput'), {
            mode: 'text/x-sql',
            lineNumbers: true,
            matchBrackets: true,
            indentWithTabs: true,
            smartIndent: true,
            lineWrapping: true,
            styleActiveLine: true,
            theme: 'default'
        });
        editor.setSize('100%', '100%');

        editor.on('change', () => {
            saveToStorage();
        });
    }

    function initTheme() {
        const savedTheme = getCurrentTheme();
        window.applyTheme(savedTheme);
        state.currentTheme = savedTheme;
        updateEditorTheme(savedTheme);
        updateThemeMenu(savedTheme);
    }

    function updateEditorTheme(themeId) {
        const theme = THEMES[themeId];
        if (theme && theme.isDark) {
            editor.setOption('theme', 'monokai');
        } else {
            editor.setOption('theme', 'default');
        }
    }

    function bindEvents() {
        document.getElementById('btnGenerate').addEventListener('click', generateER);
        document.getElementById('btnLayout').addEventListener('click', runAutoLayout);
        document.getElementById('btnUndo').addEventListener('click', undo);
        document.getElementById('btnRedo').addEventListener('click', redo);
        document.getElementById('btnTheme').addEventListener('click', toggleThemeMenu);
        document.getElementById('btnExport').addEventListener('click', toggleExportMenu);
        document.getElementById('btnGrid').addEventListener('click', toggleGrid);
        document.getElementById('btnViewNetwork').addEventListener('click', () => switchViewMode('network'));
        document.getElementById('btnViewTable').addEventListener('click', () => switchViewMode('table'));

        document.getElementById('btnFormat').addEventListener('click', formatSQL);
        document.getElementById('btnClear').addEventListener('click', clearEditor);
        document.getElementById('btnExample').addEventListener('click', loadExample);
        document.getElementById('btnLoadExample').addEventListener('click', loadExampleAndGenerate);
        document.getElementById('dialectSelect').addEventListener('change', (e) => {
            state.currentDialect = e.target.value;
        });

        document.getElementById('btnZoomIn').addEventListener('click', () => zoomBy(1.2));
        document.getElementById('btnZoomOut').addEventListener('click', () => zoomBy(0.8));
        document.getElementById('btnFitView').addEventListener('click', fitToView);
        document.getElementById('btnResetZoom').addEventListener('click', resetZoom);

        document.getElementById('btnSelectAll').addEventListener('click', selectAllTables);
        document.getElementById('btnDeselectAll').addEventListener('click', deselectAllTables);
        document.getElementById('tableSearch').addEventListener('input', filterTableList);

        document.querySelectorAll('#themeMenu .dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const themeId = item.dataset.theme;
                window.applyTheme(themeId);
                state.currentTheme = themeId;
                updateEditorTheme(themeId);
                updateThemeMenu(themeId);
                hideDropdowns();
            });
        });

        document.querySelectorAll('#exportMenu .dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                handleExport(item.dataset.export);
                hideDropdowns();
            });
        });

        document.getElementById('closeExportModal').addEventListener('click', closeExportModal);
        document.getElementById('cancelExport').addEventListener('click', closeExportModal);
        document.getElementById('confirmExport').addEventListener('click', confirmExport);
        document.getElementById('btnSelectAllTables').addEventListener('click', selectAllInModal);
        document.getElementById('btnSelectRelated').addEventListener('click', selectRelatedInModal);
        document.getElementById('btnDeselectAllTables').addEventListener('click', deselectAllInModal);

        document.getElementById('exportModal').addEventListener('click', (e) => {
            if (e.target.id === 'exportModal') closeExportModal();
        });

        document.querySelectorAll('.context-item').forEach(item => {
            item.addEventListener('click', handleContextAction);
        });

        initResizer();
        initCanvasInteraction();
        initKeyboard();
        initD3Zoom();

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.theme-selector') && !e.target.closest('.export-dropdown')) {
                hideDropdowns();
            }
            if (!e.target.closest('.context-menu')) {
                hideContextMenu();
            }
        });

        window.addEventListener('resize', () => {
            renderRelations();
        });
    }

    function initResizer() {
        const resizer = document.getElementById('resizer');
        const editorPanel = document.getElementById('editorPanel');
        let isResizing = false;

        resizer.addEventListener('mousedown', (e) => {
            isResizing = true;
            resizer.classList.add('active');
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!isResizing) return;
            const containerRect = document.querySelector('.main-content').getBoundingClientRect();
            const newWidth = e.clientX - containerRect.left;
            const minWidth = 280;
            const maxWidth = containerRect.width - 400;
            if (newWidth >= minWidth && newWidth <= maxWidth) {
                editorPanel.style.width = newWidth + 'px';
                editorPanel.style.flex = 'none';
            }
        });

        document.addEventListener('mouseup', () => {
            if (isResizing) {
                isResizing = false;
                resizer.classList.remove('active');
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
            }
        });
    }

    function initD3Zoom() {
        const canvasWrapper = document.getElementById('canvasWrapper');
        const svg = d3.select('#relationsLayer');
        const tablesLayer = document.getElementById('tablesLayer');

        const zoomBehavior = d3.zoom()
            .scaleExtent([0.2, 2])
            .on('zoom', (event) => {
                state.zoom = event.transform;
                const { x, y, k } = event.transform;
                svg.attr('transform', `translate(${x}, ${y}) scale(${k})`);
                tablesLayer.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
                updateZoomDisplay();
            })
            .filter((event) => {
                if (event.type === 'mousedown') {
                    return event.button === 1 || event.target.classList.contains('canvas-wrapper') || event.target === tablesLayer || event.target.tagName === 'svg';
                }
                return !event.target.closest('.table-card') && !event.target.closest('.network-node');
            });

        d3.select(canvasWrapper).call(zoomBehavior);

        state.zoomBehavior = zoomBehavior;
        state.zoomSelection = d3.select(canvasWrapper);
    }

    function initCanvasInteraction() {
        const canvasWrapper = document.getElementById('canvasWrapper');
        const tablesLayer = document.getElementById('tablesLayer');

        const SELECT_THRESHOLD = 5;

        canvasWrapper.addEventListener('mousedown', (e) => {
            if (e.target.classList.contains('canvas-wrapper') || e.target === tablesLayer || e.target.tagName === 'svg' || e.target.tagName === 'path' || e.target.tagName === 'line' || e.target.tagName === 'polygon') {
                if (e.button === 0 && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                    const rect = canvasWrapper.getBoundingClientRect();
                    state._mouseDownPos = {
                        x: (e.clientX - rect.left - state.zoom.x) / state.zoom.k,
                        y: (e.clientY - rect.top - state.zoom.y) / state.zoom.k
                    };
                    state._isPotentialSelecting = true;
                    e.preventDefault();
                }
            }
        });

        document.addEventListener('mousemove', (e) => {
            if (state.isDragging && state.dragTable) {
                const rect = canvasWrapper.getBoundingClientRect();
                const mouseX = (e.clientX - rect.left - state.zoom.x) / state.zoom.k;
                const mouseY = (e.clientY - rect.top - state.zoom.y) / state.zoom.k;
                const newX = mouseX - state.dragOffset.x;
                const newY = mouseY - state.dragOffset.y;
                state.positions[state.dragTable] = { x: newX, y: newY };
                updateTablePosition(state.dragTable);
                renderRelations();
            }

            if (state._isPotentialSelecting && state._mouseDownPos && !state.isSelecting) {
                const rect = canvasWrapper.getBoundingClientRect();
                const currentX = (e.clientX - rect.left - state.zoom.x) / state.zoom.k;
                const currentY = (e.clientY - rect.top - state.zoom.y) / state.zoom.k;
                const dx = Math.abs(currentX - state._mouseDownPos.x);
                const dy = Math.abs(currentY - state._mouseDownPos.y);

                if (dx > SELECT_THRESHOLD || dy > SELECT_THRESHOLD) {
                    state.isSelecting = true;
                    state.selectStart = state._mouseDownPos;
                    clearSelection();
                }
            }

            if (state.isSelecting) {
                const rect = canvasWrapper.getBoundingClientRect();
                const currentX = (e.clientX - rect.left - state.zoom.x) / state.zoom.k;
                const currentY = (e.clientY - rect.top - state.zoom.y) / state.zoom.k;

                const left = Math.min(state.selectStart.x, currentX);
                const top = Math.min(state.selectStart.y, currentY);
                const width = Math.abs(currentX - state.selectStart.x);
                const height = Math.abs(currentY - state.selectStart.y);

                showSelectionBox(left, top, width, height);
                selectTablesInBox(left, top, width, height);
            }
        });

        document.addEventListener('mouseup', (e) => {
            if (state.isDragging) {
                saveHistory();
                state.isDragging = false;
                state.dragTable = null;
            }
            if (state.isSelecting) {
                state.isSelecting = false;
                hideSelectionBox();
            }
            if (state._isPotentialSelecting && !state.isSelecting) {
                clearSelection();
            }
            state._isPotentialSelecting = false;
            state._mouseDownPos = null;
        });

        canvasWrapper.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });
    }

    function initKeyboard() {
        document.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.closest('.CodeMirror')) {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    generateER();
                }
                return;
            }

            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                generateER();
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) {
                e.preventDefault();
                undo();
            } else if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && e.shiftKey) {
                e.preventDefault();
                redo();
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'l') {
                e.preventDefault();
                runAutoLayout();
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'a') {
                e.preventDefault();
                selectAllTables();
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'd') {
                e.preventDefault();
                deselectAllTables();
            } else if ((e.metaKey || e.ctrlKey) && e.key === '0') {
                e.preventDefault();
                resetZoom();
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'e') {
                e.preventDefault();
                toggleExportMenu();
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                hideSelectedTables();
            } else if (e.key === 'Escape') {
                state.isSelecting = false;
                state._isPotentialSelecting = false;
                state._mouseDownPos = null;
                hideSelectionBox();
                clearSelection();
                hideDropdowns();
                hideContextMenu();
                closeExportModal();
            } else if (e.key === '=' || e.key === '+') {
                if (e.metaKey || e.ctrlKey) {
                    e.preventDefault();
                    zoomBy(1.2);
                }
            } else if (e.key === '-') {
                if (e.metaKey || e.ctrlKey) {
                    e.preventDefault();
                    zoomBy(0.8);
                }
            }
        });
    }

    function generateER() {
        const sql = editor.getValue();
        if (!sql.trim()) {
            showToast('请先输入 SQL 语句', 'error');
            return;
        }

        hideError();

        try {
            const result = SQLParser.parse(sql, state.currentDialect);

            if (result.tables.length === 0) {
                showError('未找到 CREATE TABLE 语句，请检查 SQL 语法');
                return;
            }

            state.tables = result.tables.map(t => ({ ...t, visible: true }));
            state.relations = result.relations;

            const hasPositions = Object.keys(state.positions).length > 0;
            if (!hasPositions) {
                state.positions = state.viewMode === 'network'
                    ? LayoutEngine.networkLayout(state.tables, state.relations)
                    : LayoutEngine.gridLayout(state.tables);
            } else {
                state.tables.forEach(t => {
                    if (!state.positions[t.name]) {
                        state.positions[t.name] = { x: 100 + Math.random() * 200, y: 100 + Math.random() * 200 };
                    }
                });
            }

            renderTables();
            renderRelations();
            updateTableList();
            document.getElementById('emptyState').classList.add('hidden');

            state.history = [];
            state.historyIndex = -1;
            saveHistory();
            updateUndoRedo();

            setTimeout(() => fitToView(), 100);

            showToast(`成功生成 ${state.tables.length} 张表，${state.relations.length} 个关系`, 'success');
            saveToStorage();
        } catch (err) {
            console.error(err);
            showError('SQL 解析失败: ' + err.message);
        }
    }

    function switchViewMode(mode) {
        if (state.viewMode === mode) return;
        state.viewMode = mode;

        document.getElementById('btnViewNetwork').classList.toggle('active', mode === 'network');
        document.getElementById('btnViewTable').classList.toggle('active', mode === 'table');

        const canvasWrapper = document.getElementById('canvasWrapper');
        canvasWrapper.classList.toggle('view-network', mode === 'network');
        canvasWrapper.classList.toggle('view-table', mode === 'table');

        if (state.tables.length > 0) {
            if (mode === 'network') {
                state.positions = LayoutEngine.networkLayout(state.tables, state.relations);
            } else {
                state.positions = LayoutEngine.gridLayout(state.tables);
            }
            renderTables();
            renderRelations();
            setTimeout(() => fitToView(), 50);
        }

        localStorage.setItem('er-view-mode', mode);
    }

    function renderTables() {
        const tablesLayer = document.getElementById('tablesLayer');
        tablesLayer.innerHTML = '';

        if (state.viewMode === 'network') {
            state.tables.forEach(table => {
                if (!table.visible) return;
                const pos = state.positions[table.name] || { x: 200, y: 200, radius: 140 };
                const node = createNetworkNode(table, pos);
                tablesLayer.appendChild(node);
            });
        } else {
            state.tables.forEach(table => {
                if (!table.visible) return;
                const pos = state.positions[table.name] || { x: 100, y: 100 };
                const card = createTableCard(table, pos);
                tablesLayer.appendChild(card);
            });
        }
    }

    function createTableCard(table, pos) {
        const { TABLE_WIDTH, calculateTableHeight } = LayoutEngine;
        const height = calculateTableHeight(table.columns);

        const card = document.createElement('div');
        card.className = 'table-card' + (table.columns.some(c => c.isPrimaryKey) ? ' has-pk' : '');
        card.dataset.tableName = table.name;
        card.style.left = pos.x + 'px';
        card.style.top = pos.y + 'px';
        card.style.width = TABLE_WIDTH + 'px';

        if (state.selectedTables.has(table.name)) {
            card.classList.add('selected');
        }

        const header = document.createElement('div');
        header.className = 'table-header';
        header.innerHTML = `
            <i class="fas fa-table table-icon"></i>
            <span class="table-title" title="${table.comment || table.name}">${table.name}</span>
        `;
        card.appendChild(header);

        const body = document.createElement('div');
        body.className = 'table-body';

        table.columns.forEach(col => {
            const row = document.createElement('div');
            row.className = 'field-row';

            let icon = '';
            let iconClass = '';
            if (col.isPrimaryKey) {
                icon = '<i class="fas fa-key"></i>';
                iconClass = 'pk';
            } else if (col.isForeignKey) {
                icon = '<i class="fas fa-link"></i>';
                iconClass = 'fk';
            }

            const nameClass = (col.isPrimaryKey ? 'pk-field' : '') + ' ' + (col.isForeignKey ? 'fk-field' : '') + ' ' + (!col.isNullable ? 'not-null' : '');
            const typeDisplay = col.rawType || col.type;

            row.innerHTML = `
                <span class="field-icon ${iconClass}">${icon}</span>
                <span class="field-name ${nameClass.trim()}">${col.name}</span>
                <span class="field-type" title="${typeDisplay}">${typeDisplay}</span>
            `;

            row.addEventListener('mouseenter', (e) => highlightRelations(col, e));
            row.addEventListener('mouseleave', () => clearHighlights());

            body.appendChild(row);

            if (col.comment) {
                const comment = document.createElement('div');
                comment.className = 'field-comment';
                comment.textContent = col.comment;
                body.appendChild(comment);
            }
        });

        card.appendChild(body);

        header.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();

            const isMultiSelect = e.metaKey || e.ctrlKey;

            if (!isMultiSelect && !state.selectedTables.has(table.name)) {
                clearSelection();
            }

            if (isMultiSelect) {
                if (state.selectedTables.has(table.name)) {
                    state.selectedTables.delete(table.name);
                    card.classList.remove('selected');
                } else {
                    state.selectedTables.add(table.name);
                    card.classList.add('selected');
                }
            } else {
                state.selectedTables.add(table.name);
                card.classList.add('selected');
            }

            state.isDragging = true;
            state.dragTable = table.name;
            card.classList.add('dragging');

            const rect = card.getBoundingClientRect();
            const canvasWrapper = document.getElementById('canvasWrapper');
            const canvasRect = canvasWrapper.getBoundingClientRect();
            state.dragOffset = {
                x: (e.clientX - canvasRect.left - state.zoom.x) / state.zoom.k - pos.x,
                y: (e.clientY - canvasRect.top - state.zoom.y) / state.zoom.k - pos.y
            };

            card.style.zIndex = '100';
        });

        header.addEventListener('mouseup', () => {
            card.classList.remove('dragging');
            card.style.zIndex = '';
        });

        card.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            state.contextMenuTable = table.name;
            showContextMenu(e.clientX, e.clientY);
        });

        card.addEventListener('click', (e) => {
            if (e.metaKey || e.ctrlKey) return;
            if (state.selectedTables.size === 1 && state.selectedTables.has(table.name)) return;
            e.stopPropagation();
        });

        return card;
    }

    function createNetworkNode(table, pos) {
        const radius = pos.radius || 140;
        const fieldPositions = LayoutEngine.calculateNetworkFieldPositions(table, pos);

        const node = document.createElement('div');
        node.className = 'network-node';
        node.dataset.tableName = table.name;
        node.style.left = (pos.x - radius) + 'px';
        node.style.top = (pos.y - radius) + 'px';
        node.style.width = (radius * 2) + 'px';
        node.style.height = (radius * 2) + 'px';

        if (state.selectedTables.has(table.name)) {
            node.classList.add('selected');
        }

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'network-lines');
        svg.setAttribute('width', radius * 2);
        svg.setAttribute('height', radius * 2);
        svg.style.position = 'absolute';
        svg.style.top = '0';
        svg.style.left = '0';
        svg.style.pointerEvents = 'none';
        svg.style.zIndex = '1';

        fieldPositions.forEach(fp => {
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', radius);
            line.setAttribute('y1', radius);
            line.setAttribute('x2', fp.x - (pos.x - radius));
            line.setAttribute('y2', fp.y - (pos.y - radius));
            line.setAttribute('class', 'network-field-line');
            if (fp.field.isPrimaryKey) {
                line.classList.add('pk-line');
            } else if (fp.field.isForeignKey) {
                line.classList.add('fk-line');
            }
            svg.appendChild(line);
        });

        node.appendChild(svg);

        const center = document.createElement('div');
        center.className = 'network-center';
        center.innerHTML = `
            <i class="fas fa-table network-icon"></i>
            <span class="network-title" title="${table.comment || table.name}">${table.name}</span>
        `;
        node.appendChild(center);

        fieldPositions.forEach(fp => {
            const fieldEl = document.createElement('div');
            fieldEl.className = 'network-field';
            fieldEl.style.left = (fp.x - (pos.x - radius)) + 'px';
            fieldEl.style.top = (fp.y - (pos.y - radius)) + 'px';

            if (fp.field.isPrimaryKey) {
                fieldEl.classList.add('pk');
            } else if (fp.field.isForeignKey) {
                fieldEl.classList.add('fk');
            }

            const displayName = fp.field.name;
            const typeDisplay = fp.field.rawType || fp.field.type;
            fieldEl.innerHTML = `
                <span class="network-field-name" title="${displayName} (${typeDisplay})">${displayName}</span>
            `;

            fieldEl.addEventListener('mouseenter', (e) => highlightRelations(fp.field, e));
            fieldEl.addEventListener('mouseleave', () => clearHighlights());

            node.appendChild(fieldEl);
        });

        center.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();

            const isMultiSelect = e.metaKey || e.ctrlKey;

            if (!isMultiSelect && !state.selectedTables.has(table.name)) {
                clearSelection();
            }

            if (isMultiSelect) {
                if (state.selectedTables.has(table.name)) {
                    state.selectedTables.delete(table.name);
                    node.classList.remove('selected');
                } else {
                    state.selectedTables.add(table.name);
                    node.classList.add('selected');
                }
            } else {
                state.selectedTables.add(table.name);
                node.classList.add('selected');
            }

            state.isDragging = true;
            state.dragTable = table.name;
            node.classList.add('dragging');

            const canvasWrapper = document.getElementById('canvasWrapper');
            const canvasRect = canvasWrapper.getBoundingClientRect();
            state.dragOffset = {
                x: (e.clientX - canvasRect.left - state.zoom.x) / state.zoom.k - pos.x,
                y: (e.clientY - canvasRect.top - state.zoom.y) / state.zoom.k - pos.y
            };

            node.style.zIndex = '100';
        });

        center.addEventListener('mouseup', () => {
            node.classList.remove('dragging');
            node.classList.add('bouncing');
            setTimeout(() => node.classList.remove('bouncing'), 400);
            node.style.zIndex = '';
        });

        node.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            state.contextMenuTable = table.name;
            showContextMenu(e.clientX, e.clientY);
        });

        return node;
    }

    function updateTablePosition(tableName) {
        const pos = state.positions[tableName];
        if (!pos) return;

        if (state.viewMode === 'network') {
            const node = document.querySelector(`.network-node[data-table-name="${tableName}"]`);
            if (node) {
                const radius = pos.radius || 140;
                node.style.left = (pos.x - radius) + 'px';
                node.style.top = (pos.y - radius) + 'px';
            }
        } else {
            const card = document.querySelector(`.table-card[data-table-name="${tableName}"]`);
            if (card) {
                card.style.left = pos.x + 'px';
                card.style.top = pos.y + 'px';
            }
        }
    }

    function renderRelations() {
        const svg = document.getElementById('relationsLayer');
        svg.innerHTML = '';

        const visibleTables = state.tables.filter(t => t.visible);
        const visibleNames = new Set(visibleTables.map(t => t.name));
        const visibleRelations = state.relations.filter(r => visibleNames.has(r.fromTable) && visibleNames.has(r.toTable));

        if (state.viewMode === 'network') {
            renderNetworkRelations(svg, visibleTables, visibleRelations);
        } else {
            renderTableRelations(svg, visibleTables, visibleRelations);
        }
    }

    function renderNetworkRelations(svg, visibleTables, visibleRelations) {
        const { calculateNetworkConnectionPoints } = LayoutEngine;

        visibleRelations.forEach(rel => {
            const fromTable = state.tables.find(t => t.name === rel.fromTable);
            const toTable = state.tables.find(t => t.name === rel.toTable);
            if (!fromTable || !toTable) return;

            const pos1 = state.positions[rel.fromTable];
            const pos2 = state.positions[rel.toTable];
            if (!pos1 || !pos2) return;

            const conn = calculateNetworkConnectionPoints(
                fromTable, pos1, toTable, pos2, rel.fromColumn, rel.toColumn
            );
            if (!conn) return;

            const { startX, startY, endX, endY, midX, midY } = conn;

            const isSelfRef = rel.fromTable === rel.toTable;

            const path1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            path1.setAttribute('x1', startX);
            path1.setAttribute('y1', startY);
            path1.setAttribute('x2', midX);
            path1.setAttribute('y2', midY);
            path1.setAttribute('class', 'relation-line');
            path1.dataset.fromTable = rel.fromTable;
            path1.dataset.toTable = rel.toTable;
            svg.appendChild(path1);

            const path2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            path2.setAttribute('x1', midX);
            path2.setAttribute('y1', midY);
            path2.setAttribute('x2', endX);
            path2.setAttribute('y2', endY);
            path2.setAttribute('class', 'relation-line');
            svg.appendChild(path2);

            const diamondSize = 14;
            const diamond = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
            const dPoints = `${midX},${midY - diamondSize} ${midX + diamondSize},${midY} ${midX},${midY + diamondSize} ${midX - diamondSize},${midY}`;
            diamond.setAttribute('points', dPoints);
            diamond.setAttribute('class', 'relation-diamond');
            diamond.dataset.relationId = rel.id;

            if (state.selectedRelation && state.selectedRelation.id === rel.id) {
                diamond.classList.add('highlighted');
                path1.classList.add('highlighted');
                path2.classList.add('highlighted');
            }

            diamond.addEventListener('mouseenter', () => {
                diamond.classList.add('highlighted');
                path1.classList.add('highlighted');
                path2.classList.add('highlighted');
            });
            diamond.addEventListener('mouseleave', () => {
                if (!state.selectedRelation || state.selectedRelation.id !== rel.id) {
                    diamond.classList.remove('highlighted');
                    path1.classList.remove('highlighted');
                    path2.classList.remove('highlighted');
                }
            });
            diamond.addEventListener('click', (e) => {
                e.stopPropagation();
                state.selectedRelation = rel;
                clearSelection();
                renderRelations();
            });

            svg.appendChild(diamond);

            const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            label.setAttribute('x', midX);
            label.setAttribute('y', midY - diamondSize - 4);
            label.setAttribute('text-anchor', 'middle');
            label.setAttribute('class', 'relation-label');
            label.textContent = '1:N';
            label.style.pointerEvents = 'none';
            svg.appendChild(label);

            [path1, path2].forEach(p => {
                p.addEventListener('mouseenter', () => {
                    p.classList.add('highlighted');
                    diamond.classList.add('highlighted');
                });
                p.addEventListener('mouseleave', () => {
                    if (!state.selectedRelation || state.selectedRelation.id !== rel.id) {
                        p.classList.remove('highlighted');
                        diamond.classList.remove('highlighted');
                    }
                });
            });
        });
    }

    function renderTableRelations(svg, visibleTables, visibleRelations) {
        const { calculateConnectionPoints, generateBezierPath } = LayoutEngine;

        visibleRelations.forEach(rel => {
            const fromTable = state.tables.find(t => t.name === rel.fromTable);
            const toTable = state.tables.find(t => t.name === rel.toTable);
            if (!fromTable || !toTable) return;

            const pos1 = state.positions[rel.fromTable];
            const pos2 = state.positions[rel.toTable];
            if (!pos1 || !pos2) return;

            const { startX, startY, endX, endY } = calculateConnectionPoints(
                fromTable, pos1, toTable, pos2, rel.fromColumn, rel.toColumn
            );

            const pathD = generateBezierPath(startX, startY, endX, endY);

            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', pathD);
            path.dataset.fromTable = rel.fromTable;
            path.dataset.toTable = rel.toTable;
            path.dataset.fromColumn = rel.fromColumn;
            path.dataset.toColumn = rel.toColumn;

            if (state.selectedRelation && state.selectedRelation.id === rel.id) {
                path.classList.add('highlighted');
            }

            path.addEventListener('mouseenter', () => {
                path.classList.add('highlighted');
            });
            path.addEventListener('mouseleave', () => {
                if (!state.selectedRelation || state.selectedRelation.id !== rel.id) {
                    path.classList.remove('highlighted');
                }
            });
            path.addEventListener('click', (e) => {
                e.stopPropagation();
                state.selectedRelation = rel;
                clearSelection();
                renderRelations();
            });

            const angle = Math.atan2(endY - startY, endX - startX);
            const arrowSize = 8;
            const arrow1X = endX - arrowSize * Math.cos(angle - Math.PI / 6);
            const arrow1Y = endY - arrowSize * Math.sin(angle - Math.PI / 6);
            const arrow2X = endX - arrowSize * Math.cos(angle + Math.PI / 6);
            const arrow2Y = endY - arrowSize * Math.sin(angle + Math.PI / 6);

            const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
            arrow.setAttribute('points', `${endX},${endY} ${arrow1X},${arrow1Y} ${arrow2X},${arrow2Y}`);
            arrow.setAttribute('class', 'relation-endpoint');
            arrow.style.fill = 'var(--relation-line)';

            svg.appendChild(path);
            svg.appendChild(arrow);
        });
    }

    function highlightRelations(col, e) {
        document.querySelectorAll('.table-card, .network-node').forEach(el => {
            el.classList.remove('highlighted');
        });
        document.querySelectorAll('#relationsLayer path, #relationsLayer line').forEach(path => {
            path.classList.remove('highlighted');
        });
        document.querySelectorAll('#relationsLayer .relation-diamond').forEach(d => {
            d.classList.remove('highlighted');
        });

        if (col.isForeignKey && col.foreignKeyTable) {
            if (state.viewMode === 'network') {
                const refNode = document.querySelector(`.network-node[data-table-name="${col.foreignKeyTable}"]`);
                if (refNode) refNode.classList.add('highlighted');
                const thisNode = document.querySelector('.network-node.dragging') || (e && e.target.closest('.network-node'));
                if (thisNode) thisNode.classList.add('highlighted');
            } else {
                const refCard = document.querySelector(`.table-card[data-table-name="${col.foreignKeyTable}"]`);
                if (refCard) refCard.classList.add('highlighted');
                const thisCard = document.querySelector('.table-card.dragging') || (e && e.target.closest('.table-card'));
                if (thisCard) thisCard.classList.add('highlighted');
            }
        }
    }

    function clearHighlights() {
        document.querySelectorAll('.table-card.highlighted, .network-node.highlighted').forEach(el => {
            el.classList.remove('highlighted');
        });
        document.querySelectorAll('#relationsLayer path:not(.selected), #relationsLayer line:not(.selected)').forEach(path => {
            path.classList.remove('highlighted');
        });
        document.querySelectorAll('#relationsLayer .relation-diamond:not(.selected)').forEach(d => {
            d.classList.remove('highlighted');
        });
    }

    function runAutoLayout() {
        if (state.tables.length === 0) {
            showToast('请先生成 ER 图', 'error');
            return;
        }

        const btn = document.getElementById('btnLayout');
        btn.disabled = true;
        btn.innerHTML = '<span class="loading-spinner"></span><span>布局中...</span>';

        const visibleTables = state.tables.filter(t => t.visible);

        LayoutEngine.forceLayout(visibleTables, state.relations,
            (positions) => {
                Object.keys(positions).forEach(name => {
                    state.positions[name] = positions[name];
                    updateTablePosition(name);
                });
                renderRelations();
            },
            (finalPositions) => {
                Object.keys(finalPositions).forEach(name => {
                    state.positions[name] = finalPositions[name];
                    updateTablePosition(name);
                });
                renderRelations();
                saveHistory();
                fitToView();
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-sitemap"></i><span>自动布局</span>';
                showToast('布局已优化', 'success');
            },
            state.positions
        );
    }

    function updateTableList() {
        const listEl = document.getElementById('tableList');
        const searchValue = document.getElementById('tableSearch').value.toLowerCase();

        listEl.innerHTML = '';

        if (state.tables.length === 0) {
            listEl.innerHTML = '<div class="empty-hint">解析 SQL 后显示表列表</div>';
            return;
        }

        const filtered = state.tables.filter(t => t.name.toLowerCase().includes(searchValue));

        filtered.forEach(table => {
            const item = document.createElement('div');
            item.className = 'table-list-item';
            item.dataset.tableName = table.name;

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = table.visible !== false;
            checkbox.addEventListener('change', () => {
                table.visible = checkbox.checked;
                renderTables();
                renderRelations();
                saveHistory();
            });

            const nameSpan = document.createElement('span');
            nameSpan.className = 'table-name';
            nameSpan.textContent = table.name;
            nameSpan.addEventListener('click', () => {
                focusTable(table.name);
            });

            const countSpan = document.createElement('span');
            countSpan.className = 'table-count';
            countSpan.textContent = table.columns.length + ' 字段';

            item.appendChild(checkbox);
            item.appendChild(nameSpan);
            item.appendChild(countSpan);
            listEl.appendChild(item);
        });
    }

    function focusTable(tableName) {
        const pos = state.positions[tableName];
        if (!pos) return;

        const canvasWrapper = document.getElementById('canvasWrapper');
        const rect = canvasWrapper.getBoundingClientRect();

        let targetX, targetY;
        if (state.viewMode === 'network') {
            targetX = rect.width / 2 - pos.x * state.zoom.k;
            targetY = rect.height / 2 - pos.y * state.zoom.k;
        } else {
            const { TABLE_WIDTH, calculateTableHeight } = LayoutEngine;
            const table = state.tables.find(t => t.name === tableName);
            const h = calculateTableHeight(table.columns);
            targetX = rect.width / 2 - (pos.x + TABLE_WIDTH / 2) * state.zoom.k;
            targetY = rect.height / 2 - (pos.y + h / 2) * state.zoom.k;
        }

        state.zoomSelection
            .transition()
            .duration(300)
            .call(
                state.zoomBehavior.transform,
                d3.zoomIdentity.translate(targetX, targetY).scale(state.zoom.k)
            );
    }

    function filterTableList() {
        updateTableList();
    }

    function selectAllTables() {
        state.tables.forEach(t => state.selectedTables.add(t.name));
        document.querySelectorAll('.table-card, .network-node').forEach(el => el.classList.add('selected'));
    }

    function deselectAllTables() {
        state.selectedTables.clear();
        document.querySelectorAll('.table-card, .network-node').forEach(el => el.classList.remove('selected'));
        state.selectedRelation = null;
        renderRelations();
    }

    function clearSelection() {
        state.selectedTables.clear();
        state.selectedRelation = null;
        document.querySelectorAll('.table-card.selected, .network-node.selected').forEach(el => el.classList.remove('selected'));
        document.querySelectorAll('#relationsLayer path.highlighted, #relationsLayer line.highlighted').forEach(p => p.classList.remove('highlighted'));
        document.querySelectorAll('#relationsLayer .relation-diamond.highlighted').forEach(d => d.classList.remove('highlighted'));
    }

    function selectTablesInBox(left, top, width, height) {
        state.selectedTables.clear();
        document.querySelectorAll('.table-card, .network-node').forEach(el => el.classList.remove('selected'));

        const { TABLE_WIDTH, calculateTableHeight } = LayoutEngine;
        const right = left + width;
        const bottom = top + height;

        state.tables.forEach(table => {
            if (!table.visible) return;
            const pos = state.positions[table.name];
            if (!pos) return;

            let inBox;
            if (state.viewMode === 'network') {
                const r = pos.radius || 140;
                inBox = pos.x - r < right && pos.x + r > left && pos.y - r < bottom && pos.y + r > top;
            } else {
                const h = calculateTableHeight(table.columns);
                inBox = pos.x < right && pos.x + TABLE_WIDTH > left && pos.y < bottom && pos.y + h > top;
            }

            if (inBox) {
                state.selectedTables.add(table.name);
                const el = document.querySelector(`[data-table-name="${table.name}"]`);
                if (el) el.classList.add('selected');
            }
        });
    }

    function showSelectionBox(x, y, w, h) {
        let box = document.querySelector('.selection-box');
        if (!box) {
            box = document.createElement('div');
            box.className = 'selection-box';
            document.getElementById('canvasWrapper').appendChild(box);
        }
        box.style.left = x + 'px';
        box.style.top = y + 'px';
        box.style.width = w + 'px';
        box.style.height = h + 'px';
        box.style.display = 'block';
    }

    function hideSelectionBox() {
        const box = document.querySelector('.selection-box');
        if (box) box.remove();
    }

    function hideSelectedTables() {
        if (state.selectedTables.size === 0) return;
        state.selectedTables.forEach(name => {
            const table = state.tables.find(t => t.name === name);
            if (table) table.visible = false;
        });
        clearSelection();
        renderTables();
        renderRelations();
        updateTableList();
        saveHistory();
        showToast('已隐藏选中表', 'info');
    }

    function zoomBy(factor) {
        state.zoomSelection.transition().duration(200).call(state.zoomBehavior.scaleBy, factor);
    }

    function resetZoom() {
        state.zoomSelection.transition().duration(300).call(state.zoomBehavior.transform, d3.zoomIdentity);
    }

    function fitToView() {
        if (state.tables.length === 0) return;

        const visibleTables = state.tables.filter(t => t.visible);
        if (visibleTables.length === 0) return;

        const canvasWrapper = document.getElementById('canvasWrapper');
        const rect = canvasWrapper.getBoundingClientRect();
        const fit = state.viewMode === 'network'
            ? LayoutEngine.fitNetworkView(rect.width, rect.height, visibleTables, state.positions, 80)
            : LayoutEngine.fitView(rect.width, rect.height, visibleTables, state.positions, 80);

        state.zoomSelection
            .transition()
            .duration(400)
            .call(
                state.zoomBehavior.transform,
                d3.zoomIdentity.translate(fit.offsetX, fit.offsetY).scale(fit.scale)
            );
    }

    function updateZoomDisplay() {
        document.getElementById('zoomLevel').textContent = Math.round(state.zoom.k * 100) + '%';
    }

    function toggleGrid() {
        state.showGrid = !state.showGrid;
        const wrapper = document.getElementById('canvasWrapper');
        const btn = document.getElementById('btnGrid');
        if (state.showGrid) {
            wrapper.classList.remove('no-grid');
            const theme = THEMES[state.currentTheme];
            if (theme) {
                updateGridBackground(theme.colors['--grid-color']);
            }
            btn.style.color = '';
        } else {
            wrapper.classList.add('no-grid');
            wrapper.style.backgroundImage = 'none';
            btn.style.color = 'var(--accent-color)';
        }
    }

    function formatSQL() {
        let sql = editor.getValue();
        if (!sql.trim()) return;

        sql = sql.replace(/\s+/g, ' ');
        sql = sql.replace(/\s*,\s*/g, ',\n    ');
        sql = sql.replace(/\(\s+/g, '(\n    ');
        sql = sql.replace(/\s+\)/g, '\n)');
        sql = sql.replace(/CREATE TABLE/gi, 'CREATE TABLE');
        sql = sql.replace(/PRIMARY KEY/gi, 'PRIMARY KEY');
        sql = sql.replace(/FOREIGN KEY/gi, 'FOREIGN KEY');
        sql = sql.replace(/REFERENCES/gi, 'REFERENCES');
        sql = sql.replace(/NOT NULL/gi, 'NOT NULL');
        sql = sql.replace(/DEFAULT/gi, 'DEFAULT');
        sql = sql.replace(/COMMENT/gi, 'COMMENT');
        sql = sql.replace(/AUTO_INCREMENT/gi, 'AUTO_INCREMENT');
        sql = sql.replace(/\)([;,])/g, '\n)$1');

        const lines = sql.split('\n');
        const formatted = lines.map((line, i) => {
            if (i === 0) return line;
            if (line.trim().startsWith(')')) return line;
            return '    ' + line.trim();
        }).join('\n');

        editor.setValue(formatted);
    }

    function clearEditor() {
        editor.setValue('');
        clearAll();
    }

    function clearAll() {
        state.tables = [];
        state.relations = [];
        state.positions = {};
        document.getElementById('tablesLayer').innerHTML = '';
        document.getElementById('relationsLayer').innerHTML = '';
        document.getElementById('emptyState').classList.remove('hidden');
        updateTableList();
    }

    function loadExample() {
        editor.setValue(SQLParser.EXAMPLE_SQL);
        showToast('示例 SQL 已加载，点击「生成 ER 图」查看效果', 'info');
    }

    function loadExampleAndGenerate() {
        loadExample();
        setTimeout(() => generateER(), 100);
    }

    function updateThemeMenu(themeId) {
        document.querySelectorAll('#themeMenu .dropdown-item').forEach(item => {
            item.classList.toggle('active', item.dataset.theme === themeId);
        });
    }

    function toggleThemeMenu(e) {
        if (e) e.stopPropagation();
        const menu = document.getElementById('themeMenu');
        const exportMenu = document.getElementById('exportMenu');
        exportMenu.classList.remove('show');
        menu.classList.toggle('show');
    }

    function toggleExportMenu(e) {
        if (e) e.stopPropagation();
        const menu = document.getElementById('exportMenu');
        const themeMenu = document.getElementById('themeMenu');
        themeMenu.classList.remove('show');
        menu.classList.toggle('show');
    }

    function hideDropdowns() {
        document.getElementById('themeMenu').classList.remove('show');
        document.getElementById('exportMenu').classList.remove('show');
    }

    function handleExport(type) {
        if (state.tables.length === 0) {
            showToast('请先生成 ER 图', 'error');
            return;
        }

        switch (type) {
            case 'png-all':
                Exporter.exportPNG(state.tables, state.relations, state.positions, {
                    scale: 2,
                    background: 'theme'
                }).then(() => {
                    showToast('PNG 导出成功', 'success');
                }).catch(err => {
                    showToast('导出失败: ' + err.message, 'error');
                });
                break;
            case 'svg-all':
                Exporter.exportSVG(state.tables, state.relations, state.positions, {
                    background: 'theme'
                });
                showToast('SVG 导出成功', 'success');
                break;
            case 'png-selected':
                openExportModal();
                break;
            case 'clipboard':
                Exporter.copyToClipboard(state.tables, state.relations, state.positions)
                    .then(() => {
                        showToast('已复制到剪贴板', 'success');
                    })
                    .catch(() => {
                        showToast('已尝试下载图片', 'info');
                    });
                break;
        }
    }

    function openExportModal() {
        const modal = document.getElementById('exportModal');
        const listEl = document.getElementById('tableSelectList');
        listEl.innerHTML = '';

        state.tables.forEach(table => {
            const item = document.createElement('label');
            item.className = 'select-table-item';
            item.innerHTML = `
                <input type="checkbox" checked value="${table.name}">
                <span class="item-table-name">${table.name}</span>
            `;
            listEl.appendChild(item);
        });

        document.querySelectorAll('input[name="exportFormat"]')[0].checked = true;
        document.querySelectorAll('input[name="exportScale"]')[0].checked = true;
        document.querySelectorAll('input[name="exportBg"]')[0].checked = true;

        modal.classList.add('show');
    }

    function closeExportModal() {
        document.getElementById('exportModal').classList.remove('show');
    }

    function selectAllInModal() {
        document.querySelectorAll('#tableSelectList input[type="checkbox"]').forEach(cb => cb.checked = true);
    }

    function deselectAllInModal() {
        document.querySelectorAll('#tableSelectList input[type="checkbox"]').forEach(cb => cb.checked = false);
    }

    function selectRelatedInModal() {
        const checked = Array.from(document.querySelectorAll('#tableSelectList input[type="checkbox"]:checked')).map(cb => cb.value);
        if (checked.length === 0) {
            showToast('请先选中一个表', 'info');
            return;
        }

        let allRelated = new Set(checked);
        checked.forEach(name => {
            const related = Exporter.getRelatedTables(name, state.tables, state.relations);
            related.forEach(n => allRelated.add(n));
        });

        document.querySelectorAll('#tableSelectList input[type="checkbox"]').forEach(cb => {
            cb.checked = allRelated.has(cb.value);
        });
    }

    function confirmExport() {
        const selectedTables = Array.from(document.querySelectorAll('#tableSelectList input[type="checkbox"]:checked')).map(cb => cb.value);
        if (selectedTables.length === 0) {
            showToast('请至少选择一个表', 'error');
            return;
        }

        const format = document.querySelector('input[name="exportFormat"]:checked').value;
        const scale = parseInt(document.querySelector('input[name="exportScale"]:checked').value);
        const bg = document.querySelector('input[name="exportBg"]:checked').value;

        closeExportModal();

        const options = {
            selectedTables,
            scale,
            background: bg
        };

        if (format === 'png') {
            Exporter.exportPNG(state.tables, state.relations, state.positions, options)
                .then(() => showToast('导出成功', 'success'))
                .catch(err => showToast('导出失败: ' + err.message, 'error'));
        } else {
            Exporter.exportSVG(state.tables, state.relations, state.positions, options);
            showToast('SVG 导出成功', 'success');
        }
    }

    function showContextMenu(x, y) {
        const menu = document.getElementById('contextMenu');
        menu.style.left = x + 'px';
        menu.style.top = y + 'px';
        menu.classList.add('show');
    }

    function hideContextMenu() {
        document.getElementById('contextMenu').classList.remove('show');
        state.contextMenuTable = null;
    }

    function handleContextAction(e) {
        const action = e.currentTarget.dataset.action;
        const tableName = state.contextMenuTable;
        hideContextMenu();

        if (!tableName) return;

        switch (action) {
            case 'export-table':
                Exporter.exportPNG(state.tables, state.relations, state.positions, {
                    selectedTables: [tableName],
                    scale: 2,
                    background: 'theme'
                }).then(() => showToast('导出成功', 'success'));
                break;
            case 'hide-table':
                const table = state.tables.find(t => t.name === tableName);
                if (table) {
                    table.visible = false;
                    renderTables();
                    renderRelations();
                    updateTableList();
                    saveHistory();
                }
                break;
            case 'highlight-relations':
                clearSelection();
                state.selectedTables.add(tableName);
                const el = document.querySelector(`[data-table-name="${tableName}"]`);
                if (el) el.classList.add('selected');
                const related = Exporter.getRelatedTables(tableName, state.tables, state.relations);
                related.forEach(n => {
                    if (n !== tableName) {
                        const c = document.querySelector(`[data-table-name="${n}"]`);
                        if (c) c.classList.add('highlighted');
                    }
                });
                break;
        }
    }

    function saveHistory() {
        const snapshot = JSON.stringify({
            tables: state.tables.map(t => ({ ...t })),
            positions: { ...state.positions },
            relations: [...state.relations]
        });

        state.history = state.history.slice(0, state.historyIndex + 1);
        state.history.push(snapshot);
        if (state.history.length > 50) state.history.shift();
        state.historyIndex = state.history.length - 1;
        updateUndoRedo();
    }

    function undo() {
        if (state.historyIndex <= 0) return;
        state.historyIndex--;
        restoreFromHistory();
    }

    function redo() {
        if (state.historyIndex >= state.history.length - 1) return;
        state.historyIndex++;
        restoreFromHistory();
    }

    function restoreFromHistory() {
        const snapshot = JSON.parse(state.history[state.historyIndex]);
        state.tables = snapshot.tables;
        state.positions = snapshot.positions;
        state.relations = snapshot.relations;
        clearSelection();
        renderTables();
        renderRelations();
        updateTableList();
        updateUndoRedo();

        const hasTables = state.tables.length > 0;
        document.getElementById('emptyState').classList.toggle('hidden', hasTables);
    }

    function updateUndoRedo() {
        document.getElementById('btnUndo').disabled = state.historyIndex <= 0;
        document.getElementById('btnRedo').disabled = state.historyIndex >= state.history.length - 1;
    }

    function showError(message) {
        const panel = document.getElementById('errorPanel');
        document.getElementById('errorMessage').textContent = message;
        panel.style.display = 'flex';
    }

    function hideError() {
        document.getElementById('errorPanel').style.display = 'none';
    }

    function showToast(message, type) {
        type = type || 'info';
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;

        const icons = {
            success: 'fa-check-circle',
            error: 'fa-exclamation-circle',
            info: 'fa-info-circle'
        };

        toast.innerHTML = `<i class="fas ${icons[type] || icons.info}"></i><span>${message}</span>`;
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('out');
            setTimeout(() => toast.remove(), 250);
        }, 2500);
    }

    function saveToStorage() {
        try {
            localStorage.setItem('er-sql', editor.getValue());
            localStorage.setItem('er-theme', state.currentTheme);
            localStorage.setItem('er-dialect', state.currentDialect);
        } catch (e) {}
    }

    function loadFromStorage() {
        try {
            const savedSql = localStorage.getItem('er-sql');
            const savedDialect = localStorage.getItem('er-dialect');
            const savedTheme = localStorage.getItem('er-theme');

            if (savedSql) {
                editor.setValue(savedSql);
            }
            if (savedDialect) {
                state.currentDialect = savedDialect;
                document.getElementById('dialectSelect').value = savedDialect;
            }
            if (savedTheme) {
                window.applyTheme(savedTheme);
                state.currentTheme = savedTheme;
                updateEditorTheme(savedTheme);
                updateThemeMenu(savedTheme);
            }
        } catch (e) {}
    }

    document.addEventListener('DOMContentLoaded', init);

    if (document.readyState !== 'loading') {
        init();
    }
})();
