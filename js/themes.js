const THEMES = {
    'apple-light': {
        id: 'apple-light',
        name: 'Apple Light',
        isDark: false,
        colors: {
            '--bg-primary': '#F5F5F7',
            '--bg-secondary': '#FFFFFF',
            '--bg-tertiary': '#F5F5F7',
            '--bg-elevated': '#FFFFFF',
            '--text-primary': '#1D1D1F',
            '--text-secondary': '#86868B',
            '--text-tertiary': '#AEAEB2',
            '--accent-color': '#007AFF',
            '--accent-hover': '#0066DD',
            '--accent-light': 'rgba(0, 122, 255, 0.1)',
            '--border-color': '#D2D2D7',
            '--border-light': '#E5E5EA',
            '--table-header-bg': '#007AFF',
            '--table-header-text': '#FFFFFF',
            '--table-card-bg': '#FFFFFF',
            '--pk-color': '#FF9500',
            '--fk-color': '#007AFF',
            '--relation-line': '#C7C7CC',
            '--relation-highlight': '#007AFF',
            '--grid-color': 'rgba(0, 0, 0, 0.05)',
            '--toolbar-bg': 'rgba(255, 255, 255, 0.8)',
            '--code-bg': '#FFFFFF',
            '--input-bg': '#FFFFFF'
        }
    },
    'midnight': {
        id: 'midnight',
        name: 'Midnight',
        isDark: true,
        colors: {
            '--bg-primary': '#1C1C1E',
            '--bg-secondary': '#2C2C2E',
            '--bg-tertiary': '#3A3A3C',
            '--bg-elevated': '#2C2C2E',
            '--text-primary': '#F5F5F7',
            '--text-secondary': '#8E8E93',
            '--text-tertiary': '#636366',
            '--accent-color': '#0A84FF',
            '--accent-hover': '#409CFF',
            '--accent-light': 'rgba(10, 132, 255, 0.15)',
            '--border-color': '#38383A',
            '--border-light': '#2C2C2E',
            '--table-header-bg': '#5E5CE6',
            '--table-header-text': '#FFFFFF',
            '--table-card-bg': '#2C2C2E',
            '--pk-color': '#FF9F0A',
            '--fk-color': '#0A84FF',
            '--relation-line': '#48484A',
            '--relation-highlight': '#0A84FF',
            '--grid-color': 'rgba(255, 255, 255, 0.06)',
            '--toolbar-bg': 'rgba(28, 28, 30, 0.8)',
            '--code-bg': '#1C1C1E',
            '--input-bg': '#3A3A3C'
        }
    },
    'forest': {
        id: 'forest',
        name: 'Forest',
        isDark: false,
        colors: {
            '--bg-primary': '#F2F8F4',
            '--bg-secondary': '#FFFFFF',
            '--bg-tertiary': '#E8F5EC',
            '--bg-elevated': '#FFFFFF',
            '--text-primary': '#1D1D1F',
            '--text-secondary': '#6B7B70',
            '--text-tertiary': '#AEC5B5',
            '--accent-color': '#34C759',
            '--accent-hover': '#248A3D',
            '--accent-light': 'rgba(52, 199, 89, 0.1)',
            '--border-color': '#C4E8CD',
            '--border-light': '#E8F5EC',
            '--table-header-bg': '#34C759',
            '--table-header-text': '#FFFFFF',
            '--table-card-bg': '#FFFFFF',
            '--pk-color': '#FF9500',
            '--fk-color': '#34C759',
            '--relation-line': '#A8D9B4',
            '--relation-highlight': '#34C759',
            '--grid-color': 'rgba(52, 199, 89, 0.06)',
            '--toolbar-bg': 'rgba(255, 255, 255, 0.8)',
            '--code-bg': '#FFFFFF',
            '--input-bg': '#FFFFFF'
        }
    },
    'sunset': {
        id: 'sunset',
        name: 'Sunset',
        isDark: false,
        colors: {
            '--bg-primary': '#FFF8F5',
            '--bg-secondary': '#FFFFFF',
            '--bg-tertiary': '#FFF0EB',
            '--bg-elevated': '#FFFFFF',
            '--text-primary': '#1D1D1F',
            '--text-secondary': '#8B6B5E',
            '--text-tertiary': '#C5AEA2',
            '--accent-color': '#FF9500',
            '--accent-hover': '#C93400',
            '--accent-light': 'rgba(255, 149, 0, 0.1)',
            '--border-color': '#FFD6C2',
            '--border-light': '#FFF0EB',
            '--table-header-bg': '#FF9500',
            '--table-header-text': '#FFFFFF',
            '--table-card-bg': '#FFFFFF',
            '--pk-color': '#FFCC00',
            '--fk-color': '#FF6B35',
            '--relation-line': '#FFC4A8',
            '--relation-highlight': '#FF9500',
            '--grid-color': 'rgba(255, 149, 0, 0.06)',
            '--toolbar-bg': 'rgba(255, 255, 255, 0.8)',
            '--code-bg': '#FFFFFF',
            '--input-bg': '#FFFFFF'
        }
    },
    'monochrome': {
        id: 'monochrome',
        name: 'Monochrome',
        isDark: false,
        colors: {
            '--bg-primary': '#FFFFFF',
            '--bg-secondary': '#FFFFFF',
            '--bg-tertiary': '#F5F5F7',
            '--bg-elevated': '#FFFFFF',
            '--text-primary': '#1D1D1F',
            '--text-secondary': '#86868B',
            '--text-tertiary': '#AEAEB2',
            '--accent-color': '#1D1D1F',
            '--accent-hover': '#000000',
            '--accent-light': 'rgba(0, 0, 0, 0.06)',
            '--border-color': '#D2D2D7',
            '--border-light': '#E5E5EA',
            '--table-header-bg': '#1D1D1F',
            '--table-header-text': '#FFFFFF',
            '--table-card-bg': '#FFFFFF',
            '--pk-color': '#1D1D1F',
            '--fk-color': '#6E6E73',
            '--relation-line': '#D2D2D7',
            '--relation-highlight': '#1D1D1F',
            '--grid-color': 'rgba(0, 0, 0, 0.04)',
            '--toolbar-bg': 'rgba(255, 255, 255, 0.9)',
            '--code-bg': '#FAFAFA',
            '--input-bg': '#FFFFFF'
        }
    }
};

function applyTheme(themeId) {
    const theme = THEMES[themeId];
    if (!theme) return;

    const root = document.documentElement;
    Object.entries(theme.colors).forEach(([key, value]) => {
        root.style.setProperty(key, value);
    });

    if (theme.isDark) {
        document.body.classList.add('dark-theme');
    } else {
        document.body.classList.remove('dark-theme');
    }

    updateGridBackground(theme.colors['--grid-color']);

    localStorage.setItem('er-theme', themeId);
}

function updateGridBackground(gridColor) {
    const canvasWrapper = document.querySelector('.canvas-wrapper');
    if (!canvasWrapper) return;

    const color = gridColor || 'rgba(0, 0, 0, 0.05)';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><circle cx='1' cy='1' r='1' fill='${color.replace(/'/g, "\\'")}'/></svg>`;
    const encoded = encodeURIComponent(svg).replace(/'/g, '%27').replace(/"/g, '%22');
    canvasWrapper.style.backgroundImage = `url("data:image/svg+xml,${encoded}")`;
    canvasWrapper.style.backgroundSize = '20px 20px';
}

function getCurrentTheme() {
    return localStorage.getItem('er-theme') || 'apple-light';
}

function getAllThemes() {
    return Object.values(THEMES);
}
