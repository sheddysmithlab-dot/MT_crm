from app.db.registry import RESOURCE_MODELS

print("has", "material_plans" in RESOURCE_MODELS)
m = RESOURCE_MODELS.get("material_plans")
print("model", m)
print("table", getattr(m, "__tablename__", None))
