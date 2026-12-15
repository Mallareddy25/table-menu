import QRCode from "qrcode";

export function upiPayee(uri: string) {
  if (uri.length > 2048 || !/^upi:\/\/pay\?/i.test(uri) || uri.includes("#")) return null;
  const params = new URL(uri).searchParams;
  const addresses = params.getAll("pa");
  if (addresses.length !== 1 || !/^[\w.+-]+@[\w.-]+$/.test(addresses[0])) return null;
  for (const [key, value] of params) {
    if (key.toLowerCase() === "pa" && key !== "pa") return null;
    if (key.toLowerCase() === "am" && !/^0*(\.0+)?$/.test(value)) return null;
    if (key.toLowerCase() === "cu" && value.toUpperCase() !== "INR") return null;
  }
  return addresses[0];
}

export function qrImage(uri: string) {
  return QRCode.toDataURL(uri, { width: 640, margin: 4, errorCorrectionLevel: "M" });
}
