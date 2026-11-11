# kotlinx.serialization: keep generated serializers for our models.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class com.delve.pos.** {
    *** Companion;
}
-keepclasseswithmembers class com.delve.pos.** {
    kotlinx.serialization.KSerializer serializer(...);
}
