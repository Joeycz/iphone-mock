import type { AppTheme } from "./theme";

export function ThemeToggle({
  theme,
  onThemeChange,
  className = "",
}: {
  theme: AppTheme;
  onThemeChange: (theme: AppTheme) => void;
  className?: string;
}) {
  return (
    <div className={`theme-toggle ${className}`.trim()} role="group" aria-label="页面主题">
      <button type="button" aria-pressed={theme === "dark"} onClick={() => onThemeChange("dark")}>
        暗色
      </button>
      <button type="button" aria-pressed={theme === "light"} onClick={() => onThemeChange("light")}>
        亮色
      </button>
    </div>
  );
}
