import { ARENA } from '../config';

/**
 * GLSL: three's standard material on a floor that is level and not metal. The sums are three's (r187), so the
 * picture is the same to a step of 1 in 255. They are fewer, because three's own shader has to allow for any
 * surface: here the normal is up at every pixel, so what comes from all round (the sky light and the venue's
 * reflected light) is one colour worked out at the corners, each lamp's angle is one number, and the half of
 * the sums that is for metal is left out. The floor covers half the picture, so it is the surface to do it for.
 * A floor with grit (a bump map) keeps three's shader: its normal is not level.
 */
export const LEVEL_VERTEX = /* glsl */ `
  varying vec3 vAt;
  varying vec4 vRefl;
  flat varying vec3 vAmbient;
  flat varying vec3 vAround;
  flat varying vec3 vLamp[ NUM_DIR_LIGHTS ];
  uniform mat4 uReflMatrix;
  uniform float envMapIntensity;
  uniform mat3 envMapRotation;
  uniform samplerCube envMap;
  #include <common>
  #include <uv_pars_vertex>
  #include <fog_pars_vertex>
  #include <lights_pars_begin>
  #include <shadowmap_pars_vertex>
  void main() {
    #include <uv_vertex>
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <project_vertex>
    #include <worldpos_vertex>
    #include <shadowmap_vertex>
    #include <fog_vertex>
    vAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    vRefl = uReflMatrix * vec4( vAt, 1.0 );
    vec3 up = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz;
    vAmbient = ambientLightColor;
    #if NUM_HEMI_LIGHTS > 0
      for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) vAmbient += getHemisphereLightIrradiance( hemisphereLights[ i ], up );
    #endif
    // (the roughest level of the surroundings: past the last one the last one is read)
    vAround = PI * textureLod( envMap, envMapRotation * vec3( 0.0, 1.0, 0.0 ), 20.0 ).rgb * envMapIntensity;
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) vLamp[ i ] = ( vec4( directionalLights[ i ].direction, 0.0 ) * viewMatrix ).xyz;
  }`;

/** `packed`: the colour texture carries the roughness in its alpha, so both are one read */
export const levelFragment = (packed: boolean): string => /* glsl */ `
  uniform vec3 diffuse;
  uniform float roughness;
  varying vec3 vAt;
  varying vec4 vRefl;
  flat varying vec3 vAmbient;
  flat varying vec3 vAround;
  flat varying vec3 vLamp[ NUM_DIR_LIGHTS ];
  uniform sampler2D dfgLUT;
  uniform sampler2D tRefl;
  uniform float uReflStrength;
  #include <common>
  #include <uv_pars_fragment>
  #include <map_pars_fragment>
  #include <roughnessmap_pars_fragment>
  #include <envmap_common_pars_fragment>
  #include <fog_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  const float F0 = 0.04;
  vec3 shine = vec3( 0.0 );
  vec3 lit = vec3( 0.0 );
  /** three's GGX of one lamp, for a normal that is up */
  void lamp( const in vec3 color, const in vec3 dir, const in vec3 toEye, const in float a2, const in float nv ) {
    float nl = saturate( dir.y );
    vec3 h = normalize( dir + toEye );
    float f = F_Schlick( F0, 1.0, saturate( dot( toEye, h ) ) );
    float nh = saturate( h.y );
    float d = nh * nh * ( a2 - 1.0 ) + 1.0;
    float v = 0.5 / max( nl * sqrt( a2 + ( 1.0 - a2 ) * nv * nv ) + nv * sqrt( a2 + ( 1.0 - a2 ) * nl * nl ), EPSILON );
    vec3 got = color * nl;
    shine += got * ( f * v * RECIPROCAL_PI * a2 / ( d * d ) );
    lit += got * ( 1.0 - f );
  }
  void main() {
    vec4 diffuseColor = vec4( diffuse, 1.0 );
    float roughnessFactor = roughness;
    #include <map_fragment>
    ${
      packed
        ? 'roughnessFactor *= diffuseColor.a;'
        : `#ifdef USE_ROUGHNESSMAP
      roughnessFactor *= texture2D( roughnessMap, vRoughnessMapUv ).g;
    #endif`
    }
    vec3 toEye = normalize( cameraPosition - vAt );
    float nv = saturate( toEye.y );
    float rough = clamp( roughnessFactor, 0.045, 1.0 );
    // light scattered once and more than once (three's computeMultiscattering, for one grey F0)
    vec2 fab = texture2D( dfgLUT, vec2( rough, nv ) ).rg;
    float once = F0 * fab.x + fab.y;
    float ems = 1.0 - fab.x - fab.y;
    const float FAVG = F0 + ( 1.0 - F0 ) * 0.047619;
    float more = once * FAVG / ( 1.0 - ems * FAVG ) * ems;
    float a2 = pow4( rough );
    float seen = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      if ( receiveShadow ) {
        DirectionalLightShadow s = directionalLightShadows[ 0 ];
        seen = getShadow( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[ 0 ] );
      }
    #endif
    // (the lamp that casts the shadows comes first)
    lamp( directionalLights[ 0 ].color * seen, vLamp[ 0 ], toEye, a2, nv );
    #pragma unroll_loop_start
    for ( int i = 1; i < NUM_DIR_LIGHTS; i ++ ) {
      lamp( directionalLights[ i ].color, vLamp[ i ], toEye, a2, nv );
    }
    #pragma unroll_loop_end
    vec3 bounce = normalize( mix( vec3( - toEye.x, toEye.y, - toEye.z ), vec3( 0.0, 1.0, 0.0 ), a2 ) );
    vec3 around = textureLod( envMap, envMapRotation * bounce, roughnessToMip( rough ) ).rgb * envMapIntensity;
    vec3 outgoing = diffuseColor.rgb * RECIPROCAL_PI * ( lit + ( vAmbient + vAround ) * ( 1.0 - once - more ) )
      + shine * ( 1.0 + F0 * ( 1.0 / max( 1.0 - ems, EPSILON ) - 1.0 ) )
      + around * once + vAround * RECIPROCAL_PI * more;
    // the mirror image, as \`FloorReflection.apply\` adds it to the other floors
    float blur = ${ARENA.reflection.blur.toFixed(2)} + roughnessFactor * ${ARENA.reflection.blurRough.toFixed(2)};
    vec3 mirror = min( textureLod( tRefl, vRefl.xy / vRefl.w, blur ).rgb, vec3( ${ARENA.reflection.max.toFixed(2)} ) );
    float fres = ${ARENA.reflection.facing.toFixed(3)} + ( 1.0 - ${ARENA.reflection.facing.toFixed(3)} ) * pow4( 1.0 - nv );
    outgoing += mirror * fres * uReflStrength * saturate( 1.0 - roughnessFactor * ${ARENA.reflection.roughFade.toFixed(2)} );
    gl_FragColor = vec4( outgoing, 1.0 );
    #include <fog_fragment>
  }`;
