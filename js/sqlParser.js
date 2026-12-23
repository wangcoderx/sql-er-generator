const SQLParser = (function() {

    function removeComments(sql) {
        sql = sql.replace(/--.*$/gm, '');
        sql = sql.replace(/\/\*[\s\S]*?\*\//g, '');
        sql = sql.replace(/#.*$/gm, '');
        return sql;
    }

    function splitStatements(sql) {
        const statements = [];
        let current = '';
        let inSingleQuote = false;
        let inDoubleQuote = false;
        let inBacktick = false;

        for (let i = 0; i < sql.length; i++) {
            const ch = sql[i];
            const prev = i > 0 ? sql[i - 1] : '';

            if (ch === "'" && prev !== '\\' && !inDoubleQuote && !inBacktick) {
                inSingleQuote = !inSingleQuote;
            } else if (ch === '"' && prev !== '\\' && !inSingleQuote && !inBacktick) {
                inDoubleQuote = !inDoubleQuote;
            } else if (ch === '`' && prev !== '\\' && !inSingleQuote && !inDoubleQuote) {
                inBacktick = !inBacktick;
            }

            if (ch === ';' && !inSingleQuote && !inDoubleQuote && !inBacktick) {
                if (current.trim()) {
                    statements.push(current.trim());
                }
                current = '';
            } else {
                current += ch;
            }
        }

        if (current.trim()) {
            statements.push(current.trim());
        }

        return statements;
    }

    function unquoteIdentifier(identifier) {
        if (!identifier) return identifier;
        identifier = identifier.trim();
        if ((identifier.startsWith('`') && identifier.endsWith('`')) ||
            (identifier.startsWith('"') && identifier.endsWith('"')) ||
            (identifier.startsWith('[') && identifier.endsWith(']'))) {
            return identifier.slice(1, -1);
        }
        return identifier;
    }

    function parseDefaultValue(defaultStr) {
        if (!defaultStr) return undefined;
        defaultStr = defaultStr.trim();
        if ((defaultStr.startsWith("'") && defaultStr.endsWith("'")) ||
            (defaultStr.startsWith('"') && defaultStr.endsWith('"'))) {
            return defaultStr.slice(1, -1);
        }
        return defaultStr;
    }

    function parseCreateTable(statement) {
        const table = {
            name: '',
            comment: '',
            columns: [],
            primaryKeys: [],
            foreignKeys: [],
            indexes: []
        };

        const createTableRegex = /CREATE\s+(?:TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(]+)\s*\(/i;
        const match = statement.match(createTableRegex);
        if (!match) return null;

        table.name = unquoteIdentifier(match[1]);

        let bodyStart = statement.indexOf('(', match.index + match[0].length - 1);
        if (bodyStart === -1) return null;

        let depth = 0;
        let bodyEnd = -1;
        let inSingleQuote = false;
        let inDoubleQuote = false;
        let inBacktick = false;

        for (let i = bodyStart; i < statement.length; i++) {
            const ch = statement[i];
            const prev = i > 0 ? statement[i - 1] : '';

            if (ch === "'" && prev !== '\\' && !inDoubleQuote && !inBacktick) {
                inSingleQuote = !inSingleQuote;
            } else if (ch === '"' && prev !== '\\' && !inSingleQuote && !inBacktick) {
                inDoubleQuote = !inDoubleQuote;
            } else if (ch === '`' && prev !== '\\' && !inSingleQuote && !inDoubleQuote) {
                inBacktick = !inBacktick;
            }

            if (!inSingleQuote && !inDoubleQuote && !inBacktick) {
                if (ch === '(') depth++;
                if (ch === ')') {
                    depth--;
                    if (depth === 0) {
                        bodyEnd = i;
                        break;
                    }
                }
            }
        }

        if (bodyEnd === -1) return null;

        const bodyContent = statement.substring(bodyStart + 1, bodyEnd);
        const tableOptions = statement.substring(bodyEnd + 1);

        const commentMatch = tableOptions.match(/COMMENT\s*=?\s*['"]([^'"]*)['"]/i);
        if (commentMatch) {
            table.comment = commentMatch[1];
        }

        const elements = splitTableElements(bodyContent);

        elements.forEach(element => {
            element = element.trim();
            if (!element) return;

            const upperElement = element.toUpperCase().trim();

            if (upperElement.startsWith('PRIMARY KEY')) {
                parsePrimaryKeyConstraint(element, table);
            } else if (upperElement.startsWith('FOREIGN KEY')) {
                parseForeignKeyConstraint(element, table);
            } else if (upperElement.startsWith('UNIQUE') || upperElement.startsWith('KEY') || upperElement.startsWith('INDEX')) {
                parseIndexConstraint(element, table);
            } else if (upperElement.startsWith('CONSTRAINT')) {
                if (upperElement.includes('FOREIGN KEY')) {
                    parseForeignKeyConstraint(element, table);
                } else if (upperElement.includes('PRIMARY KEY')) {
                    parsePrimaryKeyConstraint(element, table);
                } else if (upperElement.includes('UNIQUE')) {
                    parseIndexConstraint(element, table);
                }
            } else {
                const column = parseColumnDefinition(element);
                if (column) {
                    table.columns.push(column);
                    if (column.isPrimaryKey) {
                        table.primaryKeys.push(column.name);
                    }
                    if (column.isForeignKey && column.foreignKeyTable) {
                        table.foreignKeys.push({
                            columns: [column.name],
                            refTable: column.foreignKeyTable,
                            refColumns: [column.foreignKeyColumn || 'id']
                        });
                    }
                }
            }
        });

        return table;
    }

    function splitTableElements(bodyContent) {
        const elements = [];
        let current = '';
        let depth = 0;
        let inSingleQuote = false;
        let inDoubleQuote = false;
        let inBacktick = false;

        for (let i = 0; i < bodyContent.length; i++) {
            const ch = bodyContent[i];
            const prev = i > 0 ? bodyContent[i - 1] : '';

            if (ch === "'" && prev !== '\\' && !inDoubleQuote && !inBacktick) {
                inSingleQuote = !inSingleQuote;
            } else if (ch === '"' && prev !== '\\' && !inSingleQuote && !inBacktick) {
                inDoubleQuote = !inDoubleQuote;
            } else if (ch === '`' && prev !== '\\' && !inSingleQuote && !inDoubleQuote) {
                inBacktick = !inBacktick;
            }

            if (!inSingleQuote && !inDoubleQuote && !inBacktick) {
                if (ch === '(') depth++;
                if (ch === ')') depth--;
                if (ch === ',' && depth === 0) {
                    elements.push(current);
                    current = '';
                    continue;
                }
            }

            current += ch;
        }

        if (current.trim()) {
            elements.push(current);
        }

        return elements;
    }

    function parseColumnDefinition(def) {
        const column = {
            name: '',
            type: '',
            rawType: '',
            isPrimaryKey: false,
            isForeignKey: false,
            isNullable: true,
            isUnique: false,
            isAutoIncrement: false,
            defaultValue: undefined,
            comment: undefined,
            foreignKeyTable: undefined,
            foreignKeyColumn: undefined
        };

        const nameTypeMatch = def.match(/^\s*(?:`([^`]+)`|"([^"]+)"|\[([^\]]+)\]|([^\s,]+))\s+([^,]+?)(?:\s+|$)/);
        if (!nameTypeMatch) return null;

        column.name = unquoteIdentifier(nameTypeMatch[1] || nameTypeMatch[2] || nameTypeMatch[3] || nameTypeMatch[4]);

        const rest = def.substring(nameTypeMatch[0].length);
        const typeStr = nameTypeMatch[5].trim();
        const typeMatch = typeStr.match(/^([A-Za-z]+)(?:\s*\(.*\))?/);
        if (typeMatch) {
            column.rawType = typeStr;
            column.type = typeMatch[1].toUpperCase();
        } else {
            column.rawType = typeStr;
            column.type = typeStr.toUpperCase();
        }

        const upperRest = rest.toUpperCase();

        if (upperRest.includes('PRIMARY KEY')) {
            column.isPrimaryKey = true;
            column.isNullable = false;
        }

        if (upperRest.includes('NOT NULL')) {
            column.isNullable = false;
        }

        if (upperRest.includes('AUTO_INCREMENT') || upperRest.includes('AUTOINCREMENT') || upperRest.includes('SERIAL') || upperRest.includes('IDENTITY')) {
            column.isAutoIncrement = true;
        }

        if (upperRest.includes('UNIQUE')) {
            column.isUnique = true;
        }

        const defaultMatch = rest.match(/DEFAULT\s+(?:['"]([^'"]*)['"]|([^\s,]+))/i);
        if (defaultMatch) {
            column.defaultValue = defaultMatch[1] !== undefined ? defaultMatch[1] : defaultMatch[2];
        }

        const commentMatch = rest.match(/COMMENT\s+['"]([^'"]*)['"]/i);
        if (commentMatch) {
            column.comment = commentMatch[1];
        }

        const referencesMatch = rest.match(/REFERENCES\s+(?:`([^`]+)`|"([^"]+)"|\[([^\]]+)\]|([^\s(]+))(?:\s*\(\s*(?:`([^`]+)`|"([^"]+)"|\[([^\]]+)\]|([^\s)]+))\s*\))?/i);
        if (referencesMatch) {
            column.isForeignKey = true;
            column.foreignKeyTable = unquoteIdentifier(referencesMatch[1] || referencesMatch[2] || referencesMatch[3] || referencesMatch[4]);
            column.foreignKeyColumn = unquoteIdentifier(referencesMatch[5] || referencesMatch[6] || referencesMatch[7] || referencesMatch[8] || 'id');
        }

        return column;
    }

    function parsePrimaryKeyConstraint(element, table) {
        const match = element.match(/PRIMARY\s+KEY\s*\(([^)]+)\)/i);
        if (match) {
            const cols = match[1].split(',').map(c => unquoteIdentifier(c.trim()));
            cols.forEach(col => {
                if (!table.primaryKeys.includes(col)) {
                    table.primaryKeys.push(col);
                }
                const colObj = table.columns.find(c => c.name === col);
                if (colObj) {
                    colObj.isPrimaryKey = true;
                    colObj.isNullable = false;
                }
            });
        }
    }

    function parseForeignKeyConstraint(element, table) {
        const fkMatch = element.match(/FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+(?:`([^`]+)`|"([^"]+)"|\[([^\]]+)\]|([^\s(]+))\s*\(([^)]+)\)/i);
        if (fkMatch) {
            const cols = fkMatch[1].split(',').map(c => unquoteIdentifier(c.trim()));
            const refTable = unquoteIdentifier(fkMatch[2] || fkMatch[3] || fkMatch[4] || fkMatch[5]);
            const refCols = fkMatch[6].split(',').map(c => unquoteIdentifier(c.trim()));

            table.foreignKeys.push({
                columns: cols,
                refTable: refTable,
                refColumns: refCols
            });

            cols.forEach(colName => {
                const colObj = table.columns.find(c => c.name === colName);
                if (colObj) {
                    colObj.isForeignKey = true;
                    colObj.foreignKeyTable = refTable;
                    colObj.foreignKeyColumn = refCols[0];
                }
            });
        }
    }

    function parseIndexConstraint(element, table) {
        const match = element.match(/(?:UNIQUE\s+)?(?:KEY|INDEX)\s*(?:`([^`]+)`|"([^"]+)"|\[([^\]]+)\]|([^\s(]*))?\s*\(([^)]+)\)/i);
        if (match) {
            const indexName = match[1] || match[2] || match[3] || match[4] || '';
            const cols = match[5].split(',').map(c => unquoteIdentifier(c.trim()));
            table.indexes.push({
                name: indexName,
                columns: cols,
                unique: element.toUpperCase().includes('UNIQUE')
            });
        }
    }

    function buildRelations(tables) {
        const relations = [];
        const tableMap = {};

        tables.forEach(t => {
            tableMap[t.name.toLowerCase()] = t;
        });

        tables.forEach(table => {
            table.foreignKeys.forEach(fk => {
                const refTableLower = fk.refTable.toLowerCase();
                if (tableMap[refTableLower]) {
                    relations.push({
                        id: `${table.name}_${fk.columns.join('_')}_${fk.refTable}_${fk.refColumns.join('_')}`,
                        fromTable: table.name,
                        fromColumn: fk.columns[0],
                        toTable: fk.refTable,
                        toColumn: fk.refColumns[0],
                        type: '1:N'
                    });
                }
            });
        });

        return relations;
    }

    function parse(sql, dialect) {
        dialect = dialect || 'mysql';

        const cleaned = removeComments(sql);
        const statements = splitStatements(cleaned);

        const tables = [];

        statements.forEach(stmt => {
            const upperStmt = stmt.toUpperCase().trim();
            if (upperStmt.startsWith('CREATE TABLE') || upperStmt.startsWith('CREATE TEMPORARY TABLE')) {
                const table = parseCreateTable(stmt);
                if (table) {
                    tables.push(table);
                }
            }
        });

        const relations = buildRelations(tables);

        return {
            tables,
            relations
        };
    }

    const EXAMPLE_SQL = `-- 用户表示例
CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT COMMENT '用户ID',
    username VARCHAR(50) NOT NULL UNIQUE COMMENT '用户名',
    email VARCHAR(100) NOT NULL UNIQUE COMMENT '邮箱',
    password_hash VARCHAR(255) NOT NULL COMMENT '密码哈希',
    avatar_url VARCHAR(500) COMMENT '头像地址',
    status TINYINT DEFAULT 1 COMMENT '状态: 0=禁用, 1=正常',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) COMMENT='用户表';

-- 分类表
CREATE TABLE categories (
    id INT PRIMARY KEY AUTO_INCREMENT COMMENT '分类ID',
    name VARCHAR(100) NOT NULL COMMENT '分类名称',
    parent_id INT COMMENT '父分类ID',
    sort_order INT DEFAULT 0 COMMENT '排序',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (parent_id) REFERENCES categories(id)
) COMMENT='商品分类';

-- 商品表
CREATE TABLE products (
    id INT PRIMARY KEY AUTO_INCREMENT COMMENT '商品ID',
    category_id INT NOT NULL COMMENT '分类ID',
    name VARCHAR(200) NOT NULL COMMENT '商品名称',
    description TEXT COMMENT '商品描述',
    price DECIMAL(10,2) NOT NULL COMMENT '价格',
    stock INT DEFAULT 0 COMMENT '库存',
    cover_image VARCHAR(500) COMMENT '封面图',
    status TINYINT DEFAULT 1 COMMENT '上架状态',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id)
) COMMENT='商品表';

-- 订单表
CREATE TABLE orders (
    id INT PRIMARY KEY AUTO_INCREMENT COMMENT '订单ID',
    order_no VARCHAR(64) NOT NULL UNIQUE COMMENT '订单号',
    user_id INT NOT NULL COMMENT '用户ID',
    total_amount DECIMAL(12,2) NOT NULL COMMENT '订单总金额',
    status VARCHAR(20) DEFAULT 'pending' COMMENT '订单状态',
    address TEXT COMMENT '收货地址',
    remark VARCHAR(500) COMMENT '备注',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    paid_at DATETIME COMMENT '支付时间',
    FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='订单表';

-- 订单明细表
CREATE TABLE order_items (
    id INT PRIMARY KEY AUTO_INCREMENT COMMENT '明细ID',
    order_id INT NOT NULL COMMENT '订单ID',
    product_id INT NOT NULL COMMENT '商品ID',
    quantity INT NOT NULL DEFAULT 1 COMMENT '数量',
    unit_price DECIMAL(10,2) NOT NULL COMMENT '单价',
    subtotal DECIMAL(12,2) NOT NULL COMMENT '小计',
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (product_id) REFERENCES products(id)
) COMMENT='订单明细';

-- 评论表
CREATE TABLE product_comments (
    id INT PRIMARY KEY AUTO_INCREMENT,
    product_id INT NOT NULL,
    user_id INT NOT NULL,
    rating TINYINT NOT NULL COMMENT '评分 1-5',
    content TEXT COMMENT '评论内容',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES products(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='商品评论';`;

    return {
        parse,
        EXAMPLE_SQL
    };
})();
