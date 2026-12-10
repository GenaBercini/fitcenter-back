export const DIAS_POR_PAGO = 30;
const DIA_MS = 24 * 60 * 60 * 1000;

export const membresiaVigente = (user, ahora = new Date()) =>
  ["Basic", "Premium"].includes(user.membershipType) &&
  !!user.membershipEndDate &&
  new Date(user.membershipEndDate) > ahora;

export const fecha = (d) => new Date(d).toLocaleDateString("es-AR");

// Como en un gimnasio: se paga el mes en curso y, como mucho, el siguiente por adelantado
export const motivoParaNoPagar = (user, membershipType, ahora = new Date()) => {
  if (!membresiaVigente(user, ahora)) return null;
  if (user.membershipType !== membershipType) {
    return `Tenés el plan ${user.membershipType} hasta el ${fecha(user.membershipEndDate)}. Vas a poder cambiar de plan cuando venza.`;
  }
  if (new Date(user.membershipEndDate) - ahora > (DIAS_POR_PAGO + 1) * DIA_MS) {
    return `Ya pagaste el mes siguiente: tu membresía vence el ${fecha(user.membershipEndDate)}.`;
  }
  return null;
};

export const periodoPagado = (user, membershipType, ahora = new Date()) => {
  const renueva = membresiaVigente(user, ahora) && user.membershipType === membershipType;
  const desde = renueva ? new Date(user.membershipEndDate) : ahora;
  return {
    membershipStartDate: renueva && user.membershipStartDate ? user.membershipStartDate : ahora,
    membershipEndDate: new Date(desde.getTime() + DIAS_POR_PAGO * DIA_MS),
  };
};
