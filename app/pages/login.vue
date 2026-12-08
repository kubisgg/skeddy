<script setup lang="ts">
definePageMeta({ layout: false, middleware: 'guest' })
useHead({ title: 'Logowanie · Skeddy' })
</script>

<template>
  <main class="relative grid min-h-dvh bg-white lg:h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
    <div class="relative hidden items-end justify-center overflow-hidden bg-plum-950 px-16 pt-20 lg:flex">
      <div class="aspect-[5/7] h-[86%] max-w-full overflow-hidden rounded-t-full border-[10px] border-b-0 border-plum-800">
        <img src="/images/salon/interior.jpg" alt="Wnętrze barbera z ceglaną ścianą i skórzanymi fotelami" class="size-full object-cover object-[50%_45%]">
      </div>
      <div class="absolute inset-x-0 bottom-0 h-3 bg-plum-800" />
    </div>

    <div class="flex flex-col px-6 py-8 sm:px-12 lg:px-20">
      <div class="flex items-center justify-between gap-4">
        <NuxtLink to="/" class="text-2xl font-extrabold tracking-tighter text-primary">skeddy</NuxtLink>
        <NuxtLink to="/" class="text-sm font-semibold text-muted underline-offset-4 hover:underline lg:absolute lg:top-8 lg:left-12 lg:text-plum-200">
          Wróć do strony salonu
        </NuxtLink>
      </div>

      <div class="my-auto w-full max-w-sm py-12">
        <h1 class="mb-10 text-4xl font-extrabold leading-tight tracking-tighter text-balance text-highlighted">
          Dobrze cię widzieć z powrotem
        </h1>

        <LoginForm />
      </div>
    </div>
  </main>
</template>
