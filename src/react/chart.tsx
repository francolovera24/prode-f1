import { useEffect, useRef } from "react";
import { disposeChart, paintChart, type ChartOptions } from "../lib/chart";

export function LineChartView(options: ChartOptions) {
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(options);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    paintChart(el, options);
    return () => disposeChart(el);
  }, [key]);
  return <div ref={ref} className="chart" />;
}
