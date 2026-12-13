import { createLabKit } from './labPrimitives.js';
import { createArchitecture } from './labArchitecture.js';
import { createEquipment } from './labEquipment.js';
import { createLabLife } from './labLife.js';
import { createCyberAccents } from './labCyber.js';
import { createMachines } from './labMachines.js';

export function createLabEnvironment(scene) {
  const kit = createLabKit();
  const machines = createMachines(kit);
  const hatch = createArchitecture(kit);
  createEquipment(kit, machines);
  createLabLife(kit);
  createCyberAccents(kit, machines.door);
  const lab = kit.finish();
  scene.add(lab);
  return { lab, hatch, update: machines.update };
}
