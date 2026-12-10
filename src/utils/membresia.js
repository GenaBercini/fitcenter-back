export const membresiaVigente = (user, ahora = new Date()) =>
  ["Basic", "Premium"].includes(user.membershipType) &&
  !!user.membershipEndDate &&
  new Date(user.membershipEndDate) > ahora;

export const fecha = (d) => new Date(d).toLocaleDateString("es-AR");
