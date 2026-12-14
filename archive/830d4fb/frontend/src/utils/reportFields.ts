type Segment = string | number;
export type ReportField = { path: Segment[]; label: string; value: string };

export function editableFields(data: Record<string, unknown>): ReportField[] {
  const result: ReportField[] = [];
  function visit(value: unknown, path: Segment[]) {
    if (typeof value === "string") {
      result.push({ path, label: path.map(key => typeof key === "number" ? `[${key + 1}]` : key).join(" › "), value });
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, [...path, index]));
    } else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        if (/^(brand_name|report_version|report_date|id|__proto__|prototype|constructor)$|_ids?$/.test(key)) continue;
        visit(item, [...path, key]);
      }
    }
  }
  visit(data, []);
  return result;
}

// The path is selected from the current page’s editable leaves. Clone only its ancestors.
export function replaceField(data: Record<string, unknown>, path: Segment[], value: string) {
  function replace(node: unknown, depth: number): unknown {
    if (depth === path.length) return value;
    const key = path[depth];
    if (Array.isArray(node) && typeof key === "number") {
      const copy = node.slice();
      copy[key] = replace(node[key], depth + 1);
      return copy;
    }
    if (!node || typeof node !== "object" || typeof key !== "string" || !Object.prototype.hasOwnProperty.call(node, key)) {
      throw new Error("편집할 필드가 변경되었습니다.");
    }
    const record = node as Record<string, unknown>;
    return { ...record, [key]: replace(record[key], depth + 1) };
  }
  return replace(data, 0) as Record<string, unknown>;
}
