export class Course {
  constructor({ id, name, description, schedule, created_at, updated_at }) {
    this.id = id;
    this.name = name;
    this.description = description;
    this.schedule = schedule;
    this.created_at = created_at;
    this.updated_at = updated_at;
  }
}
