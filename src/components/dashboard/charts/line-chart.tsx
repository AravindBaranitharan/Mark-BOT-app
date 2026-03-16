"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TrendingUp, TrendingDown } from "lucide-react";

interface LineChartProps {
  title: string;
  description?: string;
  data: Array<{
    label: string;
    value: number;
    color?: string;
  }>;
  trend?: {
    value: number;
    isPositive: boolean;
    label: string;
  };
  className?: string;
}

export function LineChart({
  title,
  description,
  data,
  trend,
  className = "",
}: LineChartProps) {
  const maxValue = Math.max(...data.map((d) => d.value));
  const minValue = Math.min(...data.map((d) => d.value));
  const range = maxValue - minValue;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>{title}</span>
          {trend && (
            <div className="flex items-center space-x-1">
              {trend.isPositive ? (
                <TrendingUp className="h-4 w-4 text-green-600" />
              ) : (
                <TrendingDown className="h-4 w-4 text-red-600" />
              )}
              <span
                className={`text-sm font-medium ${
                  trend.isPositive ? "text-green-600" : "text-red-600"
                }`}
              >
                {trend.isPositive ? "+" : ""}
                {trend.value}%
              </span>
            </div>
          )}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {/* Simple bar chart representation */}
          <div className="flex items-end space-x-2 h-32">
            {data.map((item, index) => {
              const height =
                range > 0 ? ((item.value - minValue) / range) * 100 : 50;
              return (
                <div key={index} className="flex-1 flex flex-col items-center">
                  <div
                    className="w-full rounded-t"
                    style={{
                      height: `${height}%`,
                      backgroundColor: item.color || "#3b82f6",
                      minHeight: "4px",
                    }}
                  />
                  <div className="text-xs text-muted-foreground mt-2 text-center">
                    {item.label}
                  </div>
                  <div className="text-xs font-medium mt-1">{item.value}</div>
                </div>
              );
            })}
          </div>

          {/* Data summary */}
          <div className="grid grid-cols-2 gap-4 pt-4 border-t">
            <div>
              <p className="text-sm text-muted-foreground">Highest</p>
              <p className="text-lg font-semibold">{maxValue}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Average</p>
              <p className="text-lg font-semibold">
                {Math.round(
                  data.reduce((sum, item) => sum + item.value, 0) / data.length
                )}
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
