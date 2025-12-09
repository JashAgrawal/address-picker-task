"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Address } from "@/lib/types";

const addressSchema = z.object({
  street: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zip: z.string().optional(),
  lat: z.string().optional(),
  lng: z.string().optional(),
});

type AddressFormValues = z.infer<typeof addressSchema>;

interface AddressFormProps {
  selectedAddress: Address | null;
}

export default function AddressForm({ selectedAddress }: AddressFormProps) {
  const form = useForm<AddressFormValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      street: "",
      city: "",
      state: "",
      zip: "",
      lat: "",
      lng: "",
    },
  });

  useEffect(() => {
    if (selectedAddress) {
      form.reset({
        street:
          selectedAddress.address?.road ||
          selectedAddress.address?.suburb ||
          "",
        city:
          selectedAddress.address?.city ||
          selectedAddress.address?.town ||
          selectedAddress.address?.village ||
          "",
        state: selectedAddress.address?.state || "",
        zip: selectedAddress.address?.postcode || "",
        lat: selectedAddress.lat,
        lng: selectedAddress.lon,
      });
    }
  }, [selectedAddress, form]);

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Address Details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="street">Street / Area</Label>
            <Input
              id="street"
              {...form.register("street")}
              placeholder="Street address"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="city">City</Label>
            <Input id="city" {...form.register("city")} placeholder="City" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="state">State</Label>
            <Input id="state" {...form.register("state")} placeholder="State" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="zip">Zip Code</Label>
            <Input id="zip" {...form.register("zip")} placeholder="Zip Code" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lat">Latitude</Label>
            <Input
              id="lat"
              {...form.register("lat")}
              readOnly
              className="bg-muted"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lng">Longitude</Label>
            <Input
              id="lng"
              {...form.register("lng")}
              readOnly
              className="bg-muted"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
