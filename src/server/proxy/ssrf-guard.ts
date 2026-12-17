import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { SsrfBlockedError } from "@/lib/errors";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    value = (value << 8) + octet;
  }
  return value >>> 0;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const version = isIP(normalized);
  if (version === 4) {
    const ipInt = ipv4ToInt(normalized);
    if (ipInt === null) return true;

    return (
      inIpv4Cidr(ipInt, "0.0.0.0", 8) || // Current network
      inIpv4Cidr(ipInt, "10.0.0.0", 8) || // RFC 1918 private
      inIpv4Cidr(ipInt, "100.64.0.0", 10) || // CGNAT
      inIpv4Cidr(ipInt, "127.0.0.0", 8) || // Loopback
      inIpv4Cidr(ipInt, "169.254.0.0", 16) || // Link-local & AWS/GCP/Azure metadata
      inIpv4Cidr(ipInt, "172.16.0.0", 12) || // RFC 1918 private
      inIpv4Cidr(ipInt, "192.0.0.0", 24) || // IETF protocol assignments
      inIpv4Cidr(ipInt, "192.0.2.0", 24) || // TEST-NET-1
      inIpv4Cidr(ipInt, "192.168.0.0", 16) || // RFC 1918 private
      inIpv4Cidr(ipInt, "198.18.0.0", 15) || // Benchmarking
      inIpv4Cidr(ipInt, "198.51.100.0", 24) || // TEST-NET-2
      inIpv4Cidr(ipInt, "203.0.113.0", 24) || // TEST-NET-3
      inIpv4Cidr(ipInt, "224.0.0.0", 4) || // Multicast
      inIpv4Cidr(ipInt, "240.0.0.0", 4) // Reserved / broadcast
    );
  }

  if (version === 6) {
    // Strip zone index if present
    const addr = normalized.split("%")[0] ?? normalized;
    if (addr === "::" || addr === "::1") return true;

    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (addr.startsWith("::ffff:")) {
      const suffix = addr.slice(7);
      if (isIP(suffix) === 4) {
        return isPrivateOrReservedIp(suffix);
      }
      const hexParts = suffix.split(":");
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0] ?? "", 16);
        const lo = parseInt(hexParts[1] ?? "", 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const reconstructed = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateOrReservedIp(reconstructed);
        }
      }
      return true;
    }

    // Unique local addresses fc00::/7 (fc.. or fd..)
    if (addr.startsWith("fc") || addr.startsWith("fd")) return true;
    // Link-local fe80::/10 (fe80..febf)
    if (/^fe[89ab]/i.test(addr)) return true;
    // Multicast ff00::/8
    if (addr.startsWith("ff")) return true;

    return false;
  }

  return true;
}

export function validateUrlSyntaxAndHost(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError("URL inválida fornecida para o proxy.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError(
      `Protocolo '${parsed.protocol}' não permitido. Use apenas http:// ou https://.`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError(
      "Credenciais embutidas na URL não são permitidas. Utilize o Cofre de Credenciais.",
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".localhost")
  ) {
    throw new SsrfBlockedError(`Host '${hostname}' bloqueado pela política anti-SSRF.`);
  }

  if (isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
    throw new SsrfBlockedError(`Endereço IP privado/reservado '${hostname}' bloqueado (anti-SSRF).`);
  }

  return parsed;
}

export async function assertSafeTargetUrl(rawUrl: string): Promise<URL> {
  const parsed = validateUrlSyntaxAndHost(rawUrl);
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (isIP(hostname) !== 0) {
    return parsed;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SsrfBlockedError(`Não foi possível resolver DNS para '${hostname}'.`);
  }

  if (!addresses.length) {
    throw new SsrfBlockedError(`DNS não retornou endereços válidos para '${hostname}'.`);
  }

  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new SsrfBlockedError(
        `Host '${hostname}' resolveu para IP privado/reservado (${entry.address}) — bloqueado por anti-SSRF.`,
      );
    }
  }

  return parsed;
}
