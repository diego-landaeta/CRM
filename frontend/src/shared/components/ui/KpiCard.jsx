import { TrendUp, TrendDown } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/utils';
import useCountUp from '@/shared/hooks/useCountUp';

/**
 * KpiCard - Tarjeta de KPI reutilizable con animación opt-in.
 *
 * props:
 *  - icon: Componente Phosphor
 *  - iconBg: (sin uso desde el rediseño #1441; se acepta para no tocar cada pantalla)
 *  - label: etiqueta superior
 *  - value: valor formateado (string) — backward compatible, sin animación
 *  - numericValue: número crudo — habilita animación count-up
 *  - format: función (n) => string para formatear el número animado
 *  - badge: texto en badge de tendencia (opcional)
 *  - badgeColor: clases Tailwind para el badge
 *  - trend: 'up' | 'down'
 */
function AnimatedValue({ numericValue, format }) {
  const animated = useCountUp(numericValue);
  return <>{format ? format(animated) : Math.round(animated)}</>;
}

export default function KpiCard({
  icon: Icon,
  iconBg: _iconBg = 'bg-primary/10 text-primary',
  label,
  value = null,
  numericValue = undefined,
  format = null,
  badge = null,
  // Por defecto, el tono de «va bien». Con tokens: una sola definicion que
  // ya vale para claro y para oscuro, en vez de dos listas de colores.
  badgeColor = 'bg-success-soft text-success-soft-foreground',
  trend = 'up',
  className = '',
  // tone: prop legacy ignorada (no afecta render). Mantenida para compat
  // con call sites que la pasan; preferir iconBg/badgeColor explícitos.

  tone: _tone = null,
}) {
  const TrendIcon = trend === 'up' ? TrendUp : TrendDown;
  const showBadge = badge && badge !== '--';
  const useAnimation = typeof numericValue === 'number' && Number.isFinite(numericValue);
  // Rediseño #1441: etiqueta con su icono pequeño arriba, la cifra debajo y la
  // tendencia a la derecha. Sin el cuadrado de color: el color queda para lo que avisa.
  return (
    <div
      className={cn(
        'bg-card px-4 py-3.5 rounded-lg border border-border',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
          {Icon && <Icon size={14} weight="regular" className="flex-shrink-0" aria-hidden="true" />}
          <span className="truncate">{label}</span>
        </p>
        {showBadge && (
          // Solo el color del texto: sin la píldora de fondo, que en una fila de
          // tarjetas sumaba una mancha de color por cada una (QA ronda 5).
          <span
            className={cn(
              'flex-shrink-0 text-xs font-medium inline-flex items-center gap-1',
              badgeColor,
              'bg-transparent',
            )}
          >
            <TrendIcon size={12} weight="bold" />
            {badge}
          </span>
        )}
      </div>
      <h3 className="mt-1 text-2xl font-semibold leading-tight tabular-nums">
        {useAnimation ? <AnimatedValue numericValue={numericValue} format={format} /> : value}
      </h3>
    </div>
  );
}
