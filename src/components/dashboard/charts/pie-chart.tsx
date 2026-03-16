"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PieChartProps {
  title: string;
  description?: string;
  data: Array<{
    label: string;
    value: number;
    color: string;
  }>;
  className?: string;
}

export function PieChart({
  title,
  description,
  data,
  className = "",
}: PieChartProps) {
  const total = data.reduce((sum, item) => sum + item.value, 0);

  // Calculate percentages and angles
  const dataWithPercentages = data.map((item) => ({
    ...item,
    percentage: (item.value / total) * 100,
    angle: (item.value / total) * 360,
  }));

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div className="flex items-center space-x-6">
          {/* Simple pie chart representation */}
          <div className="relative w-32 h-32">
            <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
            {dataWithPercentages.map((item, index) => {
              const cumulativeAngle = dataWithPercentages
                .slice(0, index)
                .reduce((sum, prevItem) => sum + prevItem.angle, 0);

              return (
                <div
                  key={index}
                  className="absolute inset-0 rounded-full"
                  style={{
                    background: `conic-gradient(from ${cumulativeAngle}deg, ${item.color} 0deg ${item.angle}deg, transparent ${item.angle}deg)`,
                  }}
                />
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex-1 space-y-2">
            {dataWithPercentages.map((item, index) => (
              <div key={index} className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-sm font-medium">{item.label}</span>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold">{item.value}</div>
                  <div className="text-xs text-muted-foreground">
                    {item.percentage.toFixed(1)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Total */}
        <div className="mt-4 pt-4 border-t">
          <div className="flex justify-between items-center">
            <span className="text-sm font-medium">Total</span>
            <span className="text-lg font-bold">{total}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
