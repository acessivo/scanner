export function pageModule(
  script: string,
  options: { name: string; defaultArg: unknown; description: string },
): string;

export function pageModuleTypes(options: {
  name: string;
  argType: string;
  returnType: string;
  description: string;
  imports: string[];
}): string;
