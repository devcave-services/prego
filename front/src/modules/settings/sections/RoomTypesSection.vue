<script setup lang="ts">
import RoomTypeList from '@/components/catalog/RoomTypeList.vue'
import { Card, CardContent } from '@/components/ui/card'
import { useRoomTypesStore } from '@/stores'

const roomTypes = useRoomTypesStore()
</script>

<template>
  <Card>
    <CardContent>
      <RoomTypeList :types="roomTypes.items" :create="roomTypes.create" :update="roomTypes.update" :remove="roomTypes.remove" />
    </CardContent>
  </Card>
</template>
