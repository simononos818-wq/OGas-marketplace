'use client';

import { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sellerVerified } from '@/lib/fields';
import { isValidPricePerKg } from '@/lib/pricing';

export interface Seller {
  shopPhotoUrl?: string;
  id: string;
  businessName: string;
  ownerName?: string;
  phone: string;
  address: string;
  location?: { lat?: number; lng?: number; latitude?: number; longitude?: number };
  geolocation?: { latitude?: number; longitude?: number };
  pricePerKg?: number;
  availableSizes?: string[];
  deliveryFee?: number;
  prices?: Record<string, number>;
  rating?: number;
  isOnline?: boolean;
  isActive?: boolean;
  isApproved?: boolean;
  isVerified?: boolean;
  image?: string;
  city?: string;
  state?: string;
  landmark?: string;
  totalOrders?: number;
  distanceKm?: number;
}

export function getDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function validCoords(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { lat: latitude, lng: longitude };
}

export function extractCoords(seller: any): { lat: number; lng: number } | null {
  return (
    validCoords(seller.location?.lat, seller.location?.lng) ||
    validCoords(seller.location?.latitude, seller.location?.longitude) ||
    validCoords(seller.geolocation?.latitude, seller.geolocation?.longitude) ||
    validCoords(seller.latitude, seller.longitude)
  );
}

function derivePricePerKg(s: Seller): number {
  if (isValidPricePerKg(s.pricePerKg)) return s.pricePerKg;
  const p = s.prices || {};
  const from125 = Number(p['12.5kg'] || p['12kg'] || 0);
  if (from125 > 0) return Math.round(from125 / 12.5);
  const from6 = Number(p['6kg'] || 0);
  if (from6 > 0) return Math.round(from6 / 6);
  const from3 = Number(p['3kg'] || 0);
  if (from3 > 0) return Math.round(from3 / 3);
  return Number(s.pricePerKg || 0);
}

export function useSellers(userLat?: number | null, userLng?: number | null) {
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(
      collection(db, 'sellers'),
      where('isApproved', '==', true)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        let data = snapshot.docs.map((doc) => {
          const raw = { id: doc.id, ...doc.data() } as Seller;
          return { ...raw, pricePerKg: derivePricePerKg(raw) };
        });

        // An approved query is not enough if a document explicitly says it is not verified.
        data = data.filter((s) => s.isActive !== false && sellerVerified(s));

        if (userLat != null && userLng != null) {
          // A seller without valid shop coordinates cannot be ranked as "nearby".
          // Keep it out of this GPS-scoped result instead of assigning a fake distance.
          data = data
            .flatMap((s) => {
              const coords = extractCoords(s);
              if (!coords) return [];
              return [{ ...s, distanceKm: getDistance(userLat, userLng, coords.lat, coords.lng) }];
            })
            .sort((a, b) => (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY));
        }

        setSellers(data);
        setLoading(false);
      },
      (err) => {
        console.error('useSellers error:', err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [userLat, userLng]);

  return { sellers, loading };
}
